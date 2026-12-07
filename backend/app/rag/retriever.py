"""PostgreSQL-backed multilingual course content retriever for Phase 7 (AI Course Assistant).

Retrieves relevant passages strictly from the authenticated user's owned course's
saved transcripts and summaries, preserving source video metadata and timestamps.
Supports Latin (English / Hinglish) and Devanagari (Hindi) tokenization, broad course
overview queries, and cross-lingual fallback when course transcripts use another script.
"""

import re
import uuid
from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from app.integrations.transcripts import clean_spoken_text, is_usable_transcript_text
from app.repositories import summary_repository as summary_repo
from app.repositories import transcript_repository as transcript_repo

_STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "could", "did", "do", "does",
    "for", "from", "had", "has", "have", "he", "her", "here", "how", "i", "if", "in", "into",
    "is", "it", "its", "me", "my", "no", "not", "of", "on", "or", "our", "out", "please",
    "she", "should", "so", "some", "tell", "that", "the", "their", "them", "then", "there",
    "these", "they", "this", "to", "us", "was", "we", "were", "what", "when", "where",
    "which", "who", "why", "will", "with", "would", "you", "your",
    # Common Hinglish/Hindi helper words
    "kya", "hai", "hain", "ko", "ka", "ki", "ke", "se", "aur", "mein", "par", "ye", "woh",
    "batao", "karo", "kaise",
}

_BROAD_QUERY_TERMS = {
    "about", "overview", "summarize", "summary", "topics", "topic", "learn", "learned",
    "covered", "cover", "course", "playlist", "video", "videos", "main", "key", "points",
    "takeaways", "concepts", "explain", "introduction", "intro", "syllabus", "contents",
    "samjhao", "saar", "vishay",
}

_CHUNK_MAX_CHARS = 700
_DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
_TOKEN_RE = re.compile(r"[a-zA-Z0-9\u0900-\u097F]{2,}")


@dataclass(frozen=True)
class RetrievedPassage:
    video_id: uuid.UUID
    video_title: str
    youtube_video_id: str
    position: int
    start_seconds: float | None
    source_type: str  # "transcript" | "summary"
    text: str
    score: float


def _tokenize(text: str) -> list[str]:
    tokens = _TOKEN_RE.findall(text.lower())
    return [t for t in tokens if t not in _STOPWORDS]


def _is_broad_query(raw_query: str, query_tokens: list[str]) -> bool:
    if not query_tokens:
        return False
    lower = raw_query.lower()
    if any(
        phrase in lower
        for phrase in (
            "what is this course",
            "what is this video",
            "main topics",
            "key takeaways",
            "key concepts",
            "summarize",
            "overview",
            "what will i learn",
            "what does this teach",
        )
    ):
        return True
    non_broad = [t for t in query_tokens if t not in _BROAD_QUERY_TERMS]
    return len(non_broad) == 0


def _chunk_transcript(segments: list[dict], full_text: str) -> list[tuple[float | None, str]]:
    """Group timestamped transcript segments into readable ~700-char passages."""
    if not segments:
        words = full_text.split()
        chunks: list[tuple[float | None, str]] = []
        for i in range(0, len(words), 110):
            chunks.append((None, " ".join(words[i : i + 110])))
        return chunks

    passages: list[tuple[float | None, str]] = []
    current_parts: list[str] = []
    current_start: float | None = None
    current_len = 0

    for seg in segments:
        seg_text = str(seg.get("text") or "").strip()
        if not seg_text:
            continue
        if current_start is None:
            start_val = seg.get("start")
            current_start = float(start_val) if start_val is not None else None
        current_parts.append(seg_text)
        current_len += len(seg_text) + 1
        if current_len >= _CHUNK_MAX_CHARS:
            passages.append((current_start, " ".join(current_parts)))
            overlap = current_parts[-2:]
            current_parts = list(overlap)
            if seg.get("start") is not None:
                current_start = float(seg.get("start"))
            current_len = sum(len(p) + 1 for p in current_parts)

    if current_parts:
        passages.append((current_start, " ".join(current_parts)))
    return passages


def _score_passage(query_tokens: list[str], raw_query: str, text: str, title: str) -> float:
    if not query_tokens:
        return 0.0
    lower_text = text.lower()
    lower_title = title.lower()
    text_tokens = set(_tokenize(text))
    title_tokens = set(_tokenize(title))

    matched_unique = sum(1 for t in set(query_tokens) if t in text_tokens)
    if matched_unique == 0:
        matched_unique = sum(
            1 for t in set(query_tokens) if len(t) >= 4 and t[:4] in lower_text
        )
    if matched_unique == 0:
        # Also match against video title tokens
        title_hits = sum(1 for t in set(query_tokens) if t in title_tokens or t in lower_title)
        if title_hits == 0:
            return 0.0
        matched_unique = title_hits

    freq_bonus = sum(min(lower_text.count(t), 4) * 0.35 for t in set(query_tokens))
    title_bonus = sum(0.5 for t in set(query_tokens) if t in title_tokens or t in lower_title)
    cleaned_query = raw_query.strip().lower()
    phrase_bonus = 2.0 if len(cleaned_query) >= 6 and cleaned_query in lower_text else 0.0
    coverage = matched_unique / len(set(query_tokens))
    return (matched_unique * 1.5) + (coverage * 2.0) + freq_bonus + title_bonus + phrase_bonus


async def retrieve_course_passages(
    db: AsyncSession,
    *,
    course_id: uuid.UUID,
    query: str,
    top_k: int = 5,
    video_id: uuid.UUID | None = None,
    allow_cross_lingual_fallback: bool = False,
) -> list[RetrievedPassage]:
    """Retrieve the top matching passages from one course's transcripts and summaries."""
    query_tokens = _tokenize(query)
    if not query_tokens:
        return []

    tx_rows = await transcript_repo.list_transcripts_for_course(db, course_id)
    sum_rows = await summary_repo.list_summaries_for_course(db, course_id)

    all_passages: list[RetrievedPassage] = []
    candidates: list[RetrievedPassage] = []
    has_non_latin_content = False

    for video, summary in sum_rows:
        summary_text = (
            f"Summary: {summary.short_summary}\n"
            f"Details: {summary.detailed_summary}\n"
            f"Key points: {'; '.join(summary.key_points or [])}"
        )
        if _DEVANAGARI_RE.search(summary_text):
            has_non_latin_content = True
        video_boost = 0.6 if (video_id is not None and video.id == video_id) else 0.0
        base_passage = RetrievedPassage(
            video_id=video.id,
            video_title=video.title,
            youtube_video_id=video.youtube_video_id,
            position=video.position,
            start_seconds=None,
            source_type="summary",
            text=summary_text[:900],
            score=0.5 + video_boost,
        )
        all_passages.append(base_passage)

        score = _score_passage(query_tokens, query, summary_text, video.title)
        if score > 0:
            candidates.append(
                RetrievedPassage(
                    **{**base_passage.__dict__, "score": score + 0.2 + video_boost}
                )
            )

    for video, tx in tx_rows:
        if not is_usable_transcript_text(tx.full_text):
            continue
        cleaned_full = clean_spoken_text(tx.full_text)
        if _DEVANAGARI_RE.search(cleaned_full):
            has_non_latin_content = True
        video_boost = 0.6 if (video_id is not None and video.id == video_id) else 0.0

        for start_sec, chunk_text in _chunk_transcript(list(tx.segments or []), cleaned_full):
            cleaned_chunk = clean_spoken_text(chunk_text)
            if not cleaned_chunk:
                continue
            base_passage = RetrievedPassage(
                video_id=video.id,
                video_title=video.title,
                youtube_video_id=video.youtube_video_id,
                position=video.position,
                start_seconds=start_sec,
                source_type="transcript",
                text=cleaned_chunk,
                score=0.2 + video_boost,
            )
            all_passages.append(base_passage)

            score = _score_passage(query_tokens, query, cleaned_chunk, video.title)
            if score > 0:
                candidates.append(
                    RetrievedPassage(
                        **{**base_passage.__dict__, "score": score + video_boost}
                    )
                )

    # Support broad overview questions ("What is this course about?") or cross-lingual
    # queries (e.g. English question against a Hindi transcript).
    query_has_devanagari = bool(_DEVANAGARI_RE.search(query))
    script_mismatch = (
        allow_cross_lingual_fallback
        and all_passages
        and (has_non_latin_content != query_has_devanagari)
    )
    if not candidates and (
        (_is_broad_query(query, query_tokens) and all_passages) or script_mismatch
    ):
        candidates = sorted(all_passages, key=lambda p: (p.score, -p.position), reverse=True)

    candidates.sort(key=lambda p: p.score, reverse=True)

    selected: list[RetrievedPassage] = []
    per_video: dict[uuid.UUID, int] = {}
    for item in candidates:
        count = per_video.get(item.video_id, 0)
        if count >= 2 and len(selected) < top_k:
            continue
        selected.append(item)
        per_video[item.video_id] = count + 1
        if len(selected) >= top_k:
            break

    return selected
