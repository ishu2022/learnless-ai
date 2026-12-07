"""Business logic for Phase 6: Flashcards, Quizzes, and Quiz Attempts."""

import re
import uuid
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.integrations.llm import (
    LLMNotConfiguredError,
    LLMProviderError,
    generate_text,
    parse_json_response,
)
from app.integrations.transcripts import clean_spoken_text, is_usable_transcript_text
from app.models.quiz import Quiz, QuizAttempt, QuizQuestion
from app.models.user import User
from app.models.video import Video
from app.repositories import course_repository as course_repo
from app.repositories import study_repository as study_repo
from app.repositories import summary_repository as summary_repo
from app.repositories import transcript_repository as transcript_repo
from app.schemas.study import (
    FlashcardGenerateRequest,
    FlashcardRead,
    FlashcardReviewRequest,
    QuizAttemptCreateRequest,
    QuizAttemptQuestionFeedback,
    QuizAttemptRead,
    QuizGenerateRequest,
    QuizQuestionPublicRead,
    QuizRead,
    QuizzesOverviewResponse,
)

_MAX_SOURCE_CHARS = 28000

_FLASHCARD_PROMPT = (
    "You are an expert active-recall flashcard designer for LearnLess AI. "
    "Generate meaningful, non-repetitive Q&A flashcards strictly from the provided content.\n"
    "Quality rules:\n"
    "- Cover diverse angles: core intuition ('Why...'), mechanisms ('How...'), "
    "comparisons, edge cases, and practical application examples from the lecture.\n"
    "- Every question must test a distinct concept — never repeat or reword the same card.\n"
    "- Answers must be clear, accurate, self-contained (1-3 sentences), and grounded.\n"
    "- Never invent facts outside the provided course text.\n"
    "Respond ONLY with valid JSON:\n"
    "{\n"
    '  "flashcards": [\n'
    '    {"video_number": 1, "topic": "Concept topic", '
    '"question": "Thoughtful question?", "answer": "Clear grounded answer."}\n'
    "  ]\n"
    "}"
)

_QUIZ_PROMPT = (
    "You are an expert assessment writer for LearnLess AI. "
    "Generate conceptual and application-based multiple-choice questions with EXACTLY 4 options "
    "per question strictly from the provided course content. Never invent outside facts.\n"
    "Quality rules:\n"
    "- Focus on understanding, reasoning, predicting outcomes, debugging/error cases, "
    "comparisons, and practical scenarios taught in the lecture rather than trivial recall.\n"
    "- Ensure all 4 options are plausible, clear, and distinct — no joke distractors.\n"
    "- Vary correct_option_index across 0, 1, 2, and 3 across questions.\n"
    "- Never repeat the same question or concept.\n"
    "- Write a concise 1-2 sentence explanation clarifying why the correct option is right.\n"
    "Respond ONLY with valid JSON:\n"
    "{\n"
    '  "questions": [\n'
    "    {\n"
    '      "video_number": 1,\n'
    '      "question": "Conceptual or application question?",\n'
    '      "options": ["Option A", "Option B", "Option C", "Option D"],\n'
    '      "correct_option_index": 2,\n'
    '      "explanation": "Why this option is correct based on the course."\n'
    "    }\n"
    "  ]\n"
    "}"
)


async def _get_owned_course(db: AsyncSession, course_id: uuid.UUID, user_id: uuid.UUID):
    course = await course_repo.get_course_for_user(db, course_id=course_id, user_id=user_id)
    if course is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    return course


async def _collect_course_sources(
    db: AsyncSession, course_id: uuid.UUID, video_id: uuid.UUID | None
) -> list[dict]:
    """Collect real course material (summaries + transcripts) ordered by video position."""
    if video_id is not None:
        video = await course_repo.get_video_for_course(db, course_id=course_id, video_id=video_id)
        if video is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")

    tx_pairs = await transcript_repo.list_transcripts_for_course(db, course_id)
    sum_pairs = await summary_repo.list_summaries_for_course(db, course_id)

    summary_by_vid = {v.id: s for v, s in sum_pairs}
    tx_by_vid = {v.id: t for v, t in tx_pairs}

    videos_by_id: dict[uuid.UUID, Video] = {}
    for v, _ in tx_pairs:
        videos_by_id[v.id] = v
    for v, _ in sum_pairs:
        videos_by_id[v.id] = v

    ordered_videos = sorted(videos_by_id.values(), key=lambda v: v.position)
    if video_id is not None:
        ordered_videos = [v for v in ordered_videos if v.id == video_id]

    sources: list[dict] = []
    for idx, video in enumerate(ordered_videos, start=1):
        summary = summary_by_vid.get(video.id)
        tx = tx_by_vid.get(video.id)
        usable_tx = tx is not None and is_usable_transcript_text(tx.full_text)
        if summary is None and not usable_tx:
            continue

        parts: list[str] = []
        if summary is not None:
            parts.append(f"Summary: {summary.detailed_summary}")
            if summary.key_points:
                parts.append("Key Points: " + "; ".join(summary.key_points))
            if summary.concepts:
                c_text = "; ".join(
                    f"{c.get('term', '')}: {c.get('definition', '')}"
                    for c in summary.concepts
                )
                parts.append("Concepts: " + c_text)
        if usable_tx and tx is not None:
            parts.append(f"Transcript excerpt: {clean_spoken_text(tx.full_text)[:7000]}")

        sources.append(
            {
                "video_number": idx,
                "video": video,
                "summary": summary,
                "transcript": tx,
                "text": "\n".join(parts),
            }
        )
    return sources


def _format_source_context(sources: list[dict]) -> str:
    blocks: list[str] = []
    total = 0
    for src in sources:
        header = f"[Video {src['video_number']}: {src['video'].title}]"
        block = f"{header}\n{src['text']}"
        if total + len(block) > _MAX_SOURCE_CHARS and blocks:
            break
        blocks.append(block)
        total += len(block)
    return "\n\n".join(blocks)


def _split_sentences(text: str) -> list[str]:
    raw = re.split(r"(?<=[.!?])\s+", text.strip())
    sentences = [s.strip() for s in raw if len(s.strip()) >= 30]
    if sentences:
        return sentences
    words = text.split()
    return [" ".join(words[i : i + 25]) for i in range(0, len(words), 25) if words[i : i + 25]]


def _build_demo_flashcards(sources: list[dict], count: int) -> list[dict]:
    items: list[dict] = []
    # First prefer extracted concepts & key points, then transcript sentences.
    for src in sources:
        video = src["video"]
        summary = src["summary"]
        if summary is not None:
            for concept in summary.concepts or []:
                term = str(concept.get("term") or "").strip()
                definition = str(concept.get("definition") or "").strip()
                if term and definition:
                    items.append(
                        {
                            "video_id": video.id,
                            "topic": video.title[:255],
                            "question": f"What does '{term}' refer to in \"{video.title}\"?",
                            "answer": definition,
                        }
                    )
            for idx, point in enumerate(summary.key_points or [], start=1):
                if point:
                    items.append(
                        {
                            "video_id": video.id,
                            "topic": video.title[:255],
                            "question": f"What is key takeaway #{idx} from \"{video.title}\"?",
                            "answer": str(point),
                        }
                    )

    if len(items) < count:
        for src in sources:
            video = src["video"]
            tx = src["transcript"]
            if tx is None:
                continue
            for idx, sent in enumerate(_split_sentences(tx.full_text)[:6], start=1):
                items.append(
                    {
                        "video_id": video.id,
                        "topic": video.title[:255],
                        "question": (
                            f"[Demo] What concept is explained in excerpt #{idx} "
                            f'of "{video.title}"?'
                        ),
                        "answer": sent,
                    }
                )

    return items[:count]


def _build_demo_quiz(sources: list[dict], num_questions: int) -> list[dict]:
    """Build deterministic 4-option MCQs strictly from available course content."""
    fact_pool: list[tuple[Video, str, str]] = []
    for src in sources:
        video = src["video"]
        summary = src["summary"]
        tx = src["transcript"]
        if summary is not None:
            for c in summary.concepts or []:
                if c.get("term") and c.get("definition"):
                    fact_pool.append(
                        (
                            video,
                            f'According to "{video.title}", which statement '
                            f"describes '{c['term']}'?",
                            str(c["definition"])[:220],
                        )
                    )
            for p in summary.key_points or []:
                fact_pool.append(
                    (
                        video,
                        f"Which point is explicitly covered in \"{video.title}\"?",
                        str(p)[:220],
                    )
                )
        if tx is not None:
            for sent in _split_sentences(tx.full_text)[:5]:
                fact_pool.append(
                    (
                        video,
                        f"Which statement appears in the transcript of \"{video.title}\"?",
                        sent[:220],
                    )
                )

    fallback_distractors = [
        "This topic is explicitly stated to be outside the scope of this playlist.",
        "The instructor recommends skipping this concept completely.",
        "None of the course videos mention or explain this concept.",
        "This refers to an unrelated hardware specification not taught in this course.",
    ]

    questions: list[dict] = []
    all_answers = [ans for _, _, ans in fact_pool]

    for idx, (video, prompt, correct_ans) in enumerate(fact_pool[:num_questions]):
        distractors: list[str] = [
            ans for ans in all_answers if ans != correct_ans
        ][:3]
        for fb in fallback_distractors:
            if len(distractors) >= 3:
                break
            if fb != correct_ans and fb not in distractors:
                distractors.append(fb)

        correct_index = idx % 4
        options = distractors[:3]
        options.insert(correct_index, correct_ans)
        questions.append(
            {
                "video_id": video.id,
                "question": prompt,
                "options": options[:4],
                "correct_option_index": correct_index,
                "explanation": (
                    f"[Demo Mode] Directly grounded in \"{video.title}\": {correct_ans}"
                ),
            }
        )
    return questions


async def list_flashcards(
    db: AsyncSession, user: User, course_id: uuid.UUID
) -> list[FlashcardRead]:
    course = await _get_owned_course(db, course_id, user.id)
    videos = await course_repo.list_videos_for_course(db, course.id)
    title_by_id = {v.id: v.title for v in videos}
    cards = await study_repo.list_flashcards_for_course(db, course.id)
    return [
        FlashcardRead(
            id=c.id,
            course_id=c.course_id,
            video_id=c.video_id,
            video_title=title_by_id.get(c.video_id) if c.video_id else None,
            position=c.position,
            question=c.question,
            answer=c.answer,
            topic=c.topic,
            generation_mode=c.generation_mode,
            confidence=c.confidence,
            review_count=c.review_count,
            last_reviewed_at=c.last_reviewed_at,
            created_at=c.created_at,
        )
        for c in cards
    ]


async def review_flashcard(
    db: AsyncSession,
    user: User,
    course_id: uuid.UUID,
    flashcard_id: uuid.UUID,
    data: FlashcardReviewRequest,
) -> FlashcardRead:
    course = await _get_owned_course(db, course_id, user.id)
    card = await study_repo.get_flashcard_for_course(
        db, flashcard_id=flashcard_id, course_id=course.id
    )
    if card is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Flashcard not found")

    updated = await study_repo.update_flashcard_review(db, card, data.confidence)
    course.last_studied_at = datetime.now(UTC)
    await db.commit()

    videos = await course_repo.list_videos_for_course(db, course.id)
    title_by_id = {v.id: v.title for v in videos}
    return FlashcardRead(
        id=updated.id,
        course_id=updated.course_id,
        video_id=updated.video_id,
        video_title=title_by_id.get(updated.video_id) if updated.video_id else None,
        position=updated.position,
        question=updated.question,
        answer=updated.answer,
        topic=updated.topic,
        generation_mode=updated.generation_mode,
        confidence=updated.confidence,
        review_count=updated.review_count,
        last_reviewed_at=updated.last_reviewed_at,
        created_at=updated.created_at,
    )


async def generate_flashcards(
    db: AsyncSession,
    user: User,
    course_id: uuid.UUID,
    data: FlashcardGenerateRequest,
) -> list[FlashcardRead]:
    course = await _get_owned_course(db, course_id, user.id)
    sources = await _collect_course_sources(db, course.id, data.video_id)
    if not sources:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Extract at least one video transcript before generating flashcards.",
        )

    source_by_num = {s["video_number"]: s["video"] for s in sources}
    default_video = sources[0]["video"]

    generation_mode = "ai"
    items: list[dict] = []

    try:
        context = _format_source_context(sources)
        result = await generate_text(
            system_prompt=_FLASHCARD_PROMPT,
            user_prompt=f"Generate {data.count} flashcards from this course:\n\n{context}",
            json_mode=True,
            temperature=0.3,
        )
        parsed = parse_json_response(result.text)
        raw_cards = parsed.get("flashcards", []) if isinstance(parsed, dict) else parsed
        seen_fc: set[str] = set()
        for entry in raw_cards:
            if len(items) >= data.count:
                break
            if not isinstance(entry, dict):
                continue
            q = str(entry.get("question") or "").strip()
            a = str(entry.get("answer") or "").strip()
            norm_q = re.sub(r"\s+", " ", q.lower())
            if not q or not a or norm_q in seen_fc:
                continue
            seen_fc.add(norm_q)
            vid_num = entry.get("video_number")
            matched_video = (
                source_by_num.get(int(vid_num))
                if isinstance(vid_num, (int, float))
                else default_video
            ) or default_video
            items.append(
                {
                    "video_id": matched_video.id,
                    "topic": str(entry.get("topic") or matched_video.title)[:255],
                    "question": q,
                    "answer": a,
                }
            )
        if not items:
            raise LLMProviderError("AI did not return valid flashcards.")
    except LLMNotConfiguredError:
        generation_mode = "demo"
        items = _build_demo_flashcards(sources, data.count)
    except LLMProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from None

    if not items:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Not enough transcript content to build flashcards.",
        )

    start_pos = 0
    if data.replace:
        await study_repo.delete_flashcards_for_course(db, course.id, video_id=data.video_id)
        if data.video_id is not None:
            remaining = await study_repo.list_flashcards_for_course(db, course.id)
            start_pos = (max((c.position for c in remaining), default=-1)) + 1
    else:
        existing = await study_repo.list_flashcards_for_course(db, course.id)
        start_pos = (max((c.position for c in existing), default=-1)) + 1

    await study_repo.create_flashcards(
        db,
        course_id=course.id,
        items=items,
        generation_mode=generation_mode,
        start_position=start_pos,
    )
    await db.commit()
    return await list_flashcards(db, user, course.id)


def _quiz_to_read(
    quiz: Quiz, questions: list[QuizQuestion], title_by_vid: dict[uuid.UUID, str]
) -> QuizRead:
    return QuizRead(
        id=quiz.id,
        course_id=quiz.course_id,
        title=quiz.title,
        generation_mode=quiz.generation_mode,
        question_count=len(questions),
        questions=[
            QuizQuestionPublicRead(
                id=q.id,
                quiz_id=q.quiz_id,
                video_id=q.video_id,
                video_title=title_by_vid.get(q.video_id) if q.video_id else None,
                position=q.position,
                question=q.question,
                options=list(q.options),
            )
            for q in questions
        ],
        created_at=quiz.created_at,
    )


def _attempt_to_read(
    attempt: QuizAttempt, quiz: Quiz, questions: list[QuizQuestion]
) -> QuizAttemptRead:
    q_map = {str(q.id): q for q in questions}
    feedback: list[QuizAttemptQuestionFeedback] = []
    for entry in attempt.answers or []:
        q = q_map.get(str(entry.get("question_id")))
        if q is None:
            continue
        feedback.append(
            QuizAttemptQuestionFeedback(
                question_id=q.id,
                position=q.position,
                question=q.question,
                options=list(q.options),
                selected_index=int(entry.get("selected_index", -1)),
                correct_option_index=q.correct_option_index,
                is_correct=bool(entry.get("is_correct", False)),
                explanation=q.explanation,
            )
        )
    feedback.sort(key=lambda f: f.position)
    return QuizAttemptRead(
        id=attempt.id,
        quiz_id=attempt.quiz_id,
        quiz_title=quiz.title,
        score=attempt.score,
        total_questions=attempt.total_questions,
        percentage=attempt.percentage,
        feedback=feedback,
        created_at=attempt.created_at,
    )


async def list_quizzes_overview(
    db: AsyncSession, user: User, course_id: uuid.UUID
) -> QuizzesOverviewResponse:
    course = await _get_owned_course(db, course_id, user.id)
    videos = await course_repo.list_videos_for_course(db, course.id)
    title_by_vid = {v.id: v.title for v in videos}

    quizzes = await study_repo.list_quizzes_for_course(db, course.id)
    quiz_ids = [q.id for q in quizzes]
    all_questions = await study_repo.list_questions_for_quizzes(db, quiz_ids)
    questions_by_quiz: dict[uuid.UUID, list[QuizQuestion]] = {}
    for q in all_questions:
        questions_by_quiz.setdefault(q.quiz_id, []).append(q)

    attempts = await study_repo.list_attempts_for_course(db, course_id=course.id, user_id=user.id)

    return QuizzesOverviewResponse(
        quizzes=[
            _quiz_to_read(quiz, questions_by_quiz.get(quiz.id, []), title_by_vid)
            for quiz in quizzes
        ],
        attempts=[
            _attempt_to_read(attempt, quiz, questions_by_quiz.get(quiz.id, []))
            for attempt, quiz in attempts
        ],
    )


async def generate_quiz(
    db: AsyncSession,
    user: User,
    course_id: uuid.UUID,
    data: QuizGenerateRequest,
) -> QuizRead:
    course = await _get_owned_course(db, course_id, user.id)
    sources = await _collect_course_sources(db, course.id, data.video_id)
    if not sources:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Extract at least one video transcript before generating a quiz.",
        )

    source_by_num = {s["video_number"]: s["video"] for s in sources}
    default_video = sources[0]["video"]

    generation_mode = "ai"
    questions: list[dict] = []

    try:
        context = _format_source_context(sources)
        result = await generate_text(
            system_prompt=_QUIZ_PROMPT,
            user_prompt=(
                f"Generate {data.num_questions} multiple-choice questions (4 options each) "
                f"from this course:\n\n{context}"
            ),
            json_mode=True,
            temperature=0.3,
        )
        parsed = parse_json_response(result.text)
        raw_qs = parsed.get("questions", []) if isinstance(parsed, dict) else parsed
        seen_qs: set[str] = set()
        for entry in raw_qs:
            if len(questions) >= data.num_questions:
                break
            if not isinstance(entry, dict):
                continue
            q_text = str(entry.get("question") or "").strip()
            norm_q = re.sub(r"\s+", " ", q_text.lower())
            options = [str(o).strip() for o in (entry.get("options") or []) if str(o).strip()]
            idx = entry.get("correct_option_index")
            explanation = str(entry.get("explanation") or "").strip()
            if (
                not q_text
                or norm_q in seen_qs
                or len(options) != 4
                or not isinstance(idx, int)
                or idx < 0
                or idx > 3
            ):
                continue
            seen_qs.add(norm_q)
            vid_num = entry.get("video_number")
            matched_video = (
                source_by_num.get(int(vid_num))
                if isinstance(vid_num, (int, float))
                else default_video
            ) or default_video
            questions.append(
                {
                    "video_id": matched_video.id,
                    "question": q_text,
                    "options": options,
                    "correct_option_index": idx,
                    "explanation": explanation or f"Grounded in \"{matched_video.title}\".",
                }
            )
        if not questions:
            raise LLMProviderError("AI did not return valid 4-option quiz questions.")
    except LLMNotConfiguredError:
        generation_mode = "demo"
        questions = _build_demo_quiz(sources, data.num_questions)
    except LLMProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from None

    if not questions:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Not enough transcript content to build a quiz.",
        )

    title = (data.title or "").strip()
    if not title:
        if data.video_id is not None:
            title = f"Quiz: {default_video.title}"
        else:
            title = f"Quiz: {course.title}"

    quiz, q_rows = await study_repo.create_quiz_with_questions(
        db,
        course_id=course.id,
        title=title,
        generation_mode=generation_mode,
        questions=questions,
    )
    await db.commit()

    videos = await course_repo.list_videos_for_course(db, course.id)
    title_by_vid = {v.id: v.title for v in videos}
    return _quiz_to_read(quiz, q_rows, title_by_vid)


async def submit_quiz_attempt(
    db: AsyncSession,
    user: User,
    course_id: uuid.UUID,
    quiz_id: uuid.UUID,
    data: QuizAttemptCreateRequest,
) -> QuizAttemptRead:
    course = await _get_owned_course(db, course_id, user.id)
    quiz = await study_repo.get_quiz_for_course(db, quiz_id=quiz_id, course_id=course.id)
    if quiz is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found")

    questions = await study_repo.list_questions_for_quiz(db, quiz.id)
    if not questions:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="This quiz has no questions.",
        )

    submitted_by_qid = {ans.question_id: ans.selected_index for ans in data.answers}
    if len(submitted_by_qid) != len(questions) or any(
        q.id not in submitted_by_qid for q in questions
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please answer every question in the quiz before submitting.",
        )

    score = 0
    graded_answers: list[dict] = []
    for q in questions:
        selected = submitted_by_qid[q.id]
        is_correct = selected == q.correct_option_index
        if is_correct:
            score += 1
        graded_answers.append(
            {
                "question_id": str(q.id),
                "selected_index": selected,
                "correct_index": q.correct_option_index,
                "is_correct": is_correct,
            }
        )

    total = len(questions)
    percentage = round((score / total) * 100.0, 1)

    attempt = await study_repo.create_quiz_attempt(
        db,
        quiz_id=quiz.id,
        user_id=user.id,
        score=score,
        total_questions=total,
        percentage=percentage,
        answers=graded_answers,
    )
    await db.commit()
    return _attempt_to_read(attempt, quiz, questions)
