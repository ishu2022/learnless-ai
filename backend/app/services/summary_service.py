"""Business logic for Phase 5: generating and regenerating video summaries & notes."""

import logging
import re
import uuid
from collections import Counter

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.integrations.llm import (
    LLMNotConfiguredError,
    LLMProviderError,
    generate_text,
    parse_json_response,
)
from app.integrations.transcripts import clean_spoken_text, is_usable_transcript_text
from app.models.summary import VideoSummary
from app.models.transcript import Transcript
from app.models.user import User
from app.models.video import Video
from app.repositories import course_repository as course_repo
from app.repositories import summary_repository as summary_repo
from app.repositories import transcript_repository as transcript_repo
from app.schemas.summary import (
    ConceptItem,
    CourseSummaryBatchResponse,
    VideoSummaryRead,
)

logger = logging.getLogger(__name__)

_MAX_TRANSCRIPT_CHARS = 18000
_STOPWORDS = {
    "about", "above", "after", "again", "against", "all", "also", "and", "another", "any",
    "are", "because", "been", "before", "being", "between", "both", "but", "can", "could",
    "did", "does", "doing", "down", "during", "each", "even", "few", "for", "from",
    "further", "getting", "going", "got", "had", "has", "have", "having", "here", "how",
    "into", "just", "know", "like", "make", "many", "more", "most", "much", "need", "now",
    "off", "once", "only", "other", "our", "out", "over", "own", "really", "right", "said",
    "same", "see", "she", "should", "some", "something", "such", "take", "than", "that",
    "the", "their", "them", "then", "there", "these", "they", "thing", "things", "think",
    "this", "those", "through", "time", "too", "under", "until", "use", "using", "very",
    "want", "was", "way", "well", "were", "what", "when", "where", "which", "while", "who",
    "why", "will", "with", "would", "you", "your",
}

_SUMMARY_SYSTEM_PROMPT = (
    "You are an expert educational study assistant for LearnLess AI. "
    "Summarize the provided YouTube video transcript accurately and strictly from the "
    "transcript text. Do not invent facts that are not in the transcript. "
    "Respond ONLY with valid JSON matching this exact shape:\n"
    "{\n"
    '  "short_summary": "2-4 sentence concise summary",\n'
    '  "detailed_summary": "2-4 paragraphs explaining the full video clearly",\n'
    '  "key_points": ["bullet point 1", "bullet point 2", ...],\n'
    '  "concepts": [{"term": "Concept Name", "definition": "Clear definition from video"}],\n'
    '  "structured_notes": "Markdown notes with ## headings and bullet points"\n'
    "}"
)


def _to_read(video: Video, summary: VideoSummary) -> VideoSummaryRead:
    return VideoSummaryRead(
        id=summary.id,
        video_id=summary.video_id,
        video_title=video.title,
        video_position=video.position,
        short_summary=summary.short_summary,
        detailed_summary=summary.detailed_summary,
        key_points=list(summary.key_points or []),
        concepts=[ConceptItem(**c) for c in (summary.concepts or [])],
        structured_notes=summary.structured_notes,
        generation_mode=summary.generation_mode,
        model_name=summary.model_name,
        created_at=summary.created_at,
        updated_at=summary.updated_at,
    )


def _split_sentences(text: str) -> list[str]:
    raw = re.split(r"(?<=[.!?])\s+", text.strip())
    sentences = [s.strip() for s in raw if len(s.strip()) >= 25]
    if sentences:
        return sentences
    # Auto-generated transcripts often lack punctuation; chunk by ~28 words.
    words = text.split()
    return [" ".join(words[i : i + 28]) for i in range(0, len(words), 28) if words[i : i + 28]]


def _extract_top_terms(text: str, limit: int = 5) -> list[str]:
    words = re.findall(r"[A-Za-z][A-Za-z0-9_-]{3,}", text)
    counts = Counter(w.lower() for w in words if w.lower() not in _STOPWORDS)
    return [term for term, _ in counts.most_common(limit)]


def _build_demo_summary(video: Video, transcript: Transcript) -> dict:
    """Create a clearly labelled extractive preview strictly from the real transcript."""
    cleaned_text = clean_spoken_text(transcript.full_text)
    sentences = _split_sentences(cleaned_text)
    first_chunk = " ".join(sentences[:2]) if sentences else cleaned_text[:400]
    short_summary = (
        f"[Demo Extractive Preview] From \"{video.title}\": {first_chunk}"
    ).strip()

    # Pick representative sentences spread across the transcript for the detailed overview.
    if len(sentences) <= 6:
        sampled = sentences
    else:
        step = max(1, len(sentences) // 6)
        sampled = [sentences[i] for i in range(0, len(sentences), step)][:6]

    detailed_summary = (
        "Demo mode (extractive preview — configure OPENAI_API_KEY or GEMINI_API_KEY in .env "
        "for full AI synthesis).\n\n"
        + " ".join(sampled)
    ).strip()

    key_points = [s[:240] for s in sampled[:5]] or [transcript.full_text[:240]]

    top_terms = _extract_top_terms(cleaned_text, limit=5)
    concepts: list[dict] = []
    for term in top_terms:
        matching = next(
            (s for s in sentences if re.search(rf"\b{re.escape(term)}\b", s, re.IGNORECASE)),
            None,
        )
        concepts.append(
            {
                "term": term.capitalize(),
                "definition": (matching[:220] if matching else f"Mentioned in \"{video.title}\"."),
            }
        )

    notes_lines = [
        f"## {video.title} (Demo Extractive Notes)",
        "",
        "### Overview",
        short_summary,
        "",
        "### Key Excerpts",
    ]
    for point in key_points:
        notes_lines.append(f"- {point}")
    if concepts:
        notes_lines.extend(["", "### Frequent Terms"])
        for c in concepts:
            notes_lines.append(f"- **{c['term']}**: {c['definition']}")

    return {
        "short_summary": short_summary,
        "detailed_summary": detailed_summary,
        "key_points": key_points,
        "concepts": concepts,
        "structured_notes": "\n".join(notes_lines),
        "generation_mode": "demo",
        "model_name": "demo-extractive",
    }


async def _generate_payload(video: Video, transcript: Transcript) -> dict:
    cleaned = clean_spoken_text(transcript.full_text)
    excerpt = cleaned[:_MAX_TRANSCRIPT_CHARS]
    user_prompt = (
        f"Video title: {video.title}\n"
        f"Transcript ({len(cleaned.split())} words):\n\n{excerpt}"
    )
    try:
        result = await generate_text(
            system_prompt=_SUMMARY_SYSTEM_PROMPT,
            user_prompt=user_prompt,
            json_mode=True,
            temperature=0.2,
        )
    except LLMNotConfiguredError:
        return _build_demo_summary(video, transcript)

    parsed = parse_json_response(result.text)
    if not isinstance(parsed, dict):
        raise LLMProviderError("AI summary response was not a JSON object.")

    short_summary = str(parsed.get("short_summary") or "").strip()
    detailed_summary = str(parsed.get("detailed_summary") or "").strip()
    if not short_summary or not detailed_summary:
        raise LLMProviderError("AI summary response was missing required fields.")

    raw_points = parsed.get("key_points") or []
    key_points = [str(p).strip() for p in raw_points if str(p).strip()][:10]

    raw_concepts = parsed.get("concepts") or []
    concepts: list[dict] = []
    for item in raw_concepts[:10]:
        if isinstance(item, dict) and item.get("term") and item.get("definition"):
            concepts.append(
                {
                    "term": str(item["term"]).strip()[:120],
                    "definition": str(item["definition"]).strip(),
                }
            )

    structured_notes = str(parsed.get("structured_notes") or "").strip()
    if not structured_notes:
        structured_notes = (
            f"## {video.title}\n\n{detailed_summary}\n\n### Key Points\n"
            + "\n".join(f"- {p}" for p in key_points)
        )

    return {
        "short_summary": short_summary,
        "detailed_summary": detailed_summary,
        "key_points": key_points,
        "concepts": concepts,
        "structured_notes": structured_notes,
        "generation_mode": "ai",
        "model_name": result.model_name,
    }


async def list_course_summaries(
    db: AsyncSession, user: User, course_id: uuid.UUID
) -> list[VideoSummaryRead]:
    course = await course_repo.get_course_for_user(db, course_id=course_id, user_id=user.id)
    if course is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")

    rows = await summary_repo.list_summaries_for_course(db, course.id)
    return [_to_read(video, summary) for video, summary in rows]


async def generate_video_summary(
    db: AsyncSession,
    user: User,
    course_id: uuid.UUID,
    video_id: uuid.UUID,
    *,
    force: bool = False,
) -> VideoSummaryRead:
    course = await course_repo.get_course_for_user(db, course_id=course_id, user_id=user.id)
    if course is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")

    video = await course_repo.get_video_for_course(db, course_id=course.id, video_id=video_id)
    if video is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")

    transcript = await transcript_repo.get_transcript_by_video(db, video.id)
    if transcript is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Transcript is required before generating a summary. Extract transcripts first.",
        )
    if not is_usable_transcript_text(transcript.full_text):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                "This video's transcript has no meaningful spoken content "
                "(only non-speech cues or too few words) to summarize."
            ),
        )

    existing = await summary_repo.get_summary_by_video(db, video.id)
    if existing is not None and not force:
        return _to_read(video, existing)

    try:
        payload = await _generate_payload(video, transcript)
    except LLMProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from None

    saved = await summary_repo.upsert_summary(db, video_id=video.id, **payload)
    await db.commit()
    return _to_read(video, saved)


async def generate_course_summaries(
    db: AsyncSession,
    user: User,
    course_id: uuid.UUID,
    *,
    force: bool = False,
) -> CourseSummaryBatchResponse:
    course = await course_repo.get_course_for_user(db, course_id=course_id, user_id=user.id)
    if course is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")

    video_transcripts = await transcript_repo.list_transcripts_for_course(db, course.id)
    if not video_transcripts:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No transcripts are ready yet. Extract video transcripts first.",
        )

    existing_rows = await summary_repo.list_summaries_for_course(db, course.id)
    existing_by_video = {video.id: summary for video, summary in existing_rows}

    generated = 0
    skipped = 0
    failed = 0
    errors: list[str] = []

    for video, transcript in video_transcripts:
        if not force and video.id in existing_by_video:
            skipped += 1
            continue
        if not is_usable_transcript_text(transcript.full_text):
            skipped += 1
            errors.append(
                f"{video.title}: Skipped because transcript contains no usable spoken content."
            )
            continue
        try:
            payload = await _generate_payload(video, transcript)
            await summary_repo.upsert_summary(db, video_id=video.id, **payload)
            generated += 1
        except LLMProviderError as exc:
            failed += 1
            errors.append(f"{video.title}: {exc}")
        except Exception:
            logger.exception("Unexpected error summarizing video %s", video.id)
            failed += 1
            errors.append(f"{video.title}: Unexpected summarization error.")

    await db.commit()
    all_rows = await summary_repo.list_summaries_for_course(db, course.id)
    return CourseSummaryBatchResponse(
        generated_count=generated,
        skipped_count=skipped,
        failed_count=failed,
        errors=errors,
        summaries=[_to_read(video, summary) for video, summary in all_rows],
    )
