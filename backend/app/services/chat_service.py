"""Business logic for Phase 7: Course-scoped AI Course Assistant with history."""

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.integrations.llm import (
    LLMNotConfiguredError,
    LLMProviderError,
    generate_text,
    is_llm_configured,
)
from app.integrations.transcripts import is_usable_transcript_text
from app.models.chat_message import ChatMessage
from app.models.user import User
from app.rag.retriever import RetrievedPassage, retrieve_course_passages
from app.repositories import chat_repository as chat_repo
from app.repositories import course_repository as course_repo
from app.repositories import summary_repository as summary_repo
from app.repositories import transcript_repository as transcript_repo
from app.schemas.chat import ChatAskRequest, ChatAskResponse, ChatMessageRead, ChatSource

_NO_CONTENT_REPLY = (
    "This course has no extracted transcripts or summaries yet, so I cannot answer questions "
    "from the course material. Please extract transcripts first."
)

_UNAVAILABLE_IN_COURSE_REPLY = (
    "I could not find information about that in this course's transcripts or summaries. "
    "Try rephrasing your question or asking about a topic covered in the course videos."
)

_CHAT_SYSTEM_PROMPT = (
    "You are the LearnLess AI Course Assistant. Answer the student's question clearly and "
    "in student-friendly language using ONLY the provided course excerpts below. "
    "Support questions in English, Hindi, or Hinglish regardless of the transcript language, "
    "and reply in the same language used by the student. "
    "Include key concepts and brief examples when supported by the excerpts, and cite the source "
    "video number/title. If the provided excerpts do NOT contain the answer, respond clearly "
    "that the answer is not available in the course material — never guess or invent facts."
)


async def _get_owned_course(db: AsyncSession, course_id: uuid.UUID, user_id: uuid.UUID):
    course = await course_repo.get_course_for_user(db, course_id=course_id, user_id=user_id)
    if course is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    return course


def _to_read(msg: ChatMessage) -> ChatMessageRead:
    return ChatMessageRead(
        id=msg.id,
        course_id=msg.course_id,
        role=msg.role,
        content=msg.content,
        sources=[ChatSource(**s) for s in (msg.sources or [])],
        answered_from_course=msg.answered_from_course,
        generation_mode=msg.generation_mode,
        created_at=msg.created_at,
    )


def _format_timestamp(seconds: float | None) -> str:
    if seconds is None:
        return ""
    total = max(0, int(seconds))
    mins, secs = divmod(total, 60)
    hours, mins = divmod(mins, 60)
    if hours > 0:
        return f" ({hours}:{mins:02d}:{secs:02d})"
    return f" ({mins}:{secs:02d})"


def _passage_to_source_dict(p: RetrievedPassage) -> dict:
    return {
        "video_id": str(p.video_id),
        "video_title": p.video_title,
        "youtube_video_id": p.youtube_video_id,
        "position": p.position,
        "start_seconds": p.start_seconds,
        "source_type": p.source_type,
        "excerpt": p.text[:260],
    }


def _dedupe_sources(passages: list[RetrievedPassage]) -> list[dict]:
    seen: set[tuple[str, str]] = set()
    sources: list[dict] = []
    for p in passages:
        key = (str(p.video_id), p.source_type)
        if key in seen:
            continue
        seen.add(key)
        sources.append(_passage_to_source_dict(p))
    return sources


def _build_demo_answer(question: str, passages: list[RetrievedPassage]) -> str:
    lines = [
        "[Demo Extractive Mode — configure OPENAI_API_KEY or GEMINI_API_KEY in .env for "
        "synthesized AI answers]\n",
        f"Here is what I found in this course for \"{question}\":",
    ]
    for p in passages[:3]:
        ts = _format_timestamp(p.start_seconds)
        lines.append(
            f"- **Video {p.position + 1}: {p.video_title}{ts}** ({p.source_type}): "
            f"{p.text[:320]}"
        )
    return "\n".join(lines)


async def list_chat_history(
    db: AsyncSession, user: User, course_id: uuid.UUID
) -> list[ChatMessageRead]:
    course = await _get_owned_course(db, course_id, user.id)
    rows = await chat_repo.list_messages_for_course(db, course_id=course.id, user_id=user.id)
    return [_to_read(m) for m in rows]


async def clear_chat_history(db: AsyncSession, user: User, course_id: uuid.UUID) -> None:
    course = await _get_owned_course(db, course_id, user.id)
    await chat_repo.delete_messages_for_course(db, course_id=course.id, user_id=user.id)
    await db.commit()


async def ask_course_assistant(
    db: AsyncSession, user: User, course_id: uuid.UUID, data: ChatAskRequest
) -> ChatAskResponse:
    course = await _get_owned_course(db, course_id, user.id)

    if data.video_id is not None:
        video = await course_repo.get_video_for_course(
            db, course_id=course.id, video_id=data.video_id
        )
        if video is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")

    prior_history = await chat_repo.list_messages_for_course(
        db, course_id=course.id, user_id=user.id
    )
    recent_turns = [
        f"{'Student' if m.role == 'user' else 'Assistant'}: {m.content[:350]}"
        for m in prior_history[-4:]
    ]

    tx_rows = await transcript_repo.list_transcripts_for_course(db, course.id)
    usable_tx_rows = [
        (v, tx) for v, tx in tx_rows if is_usable_transcript_text(tx.full_text)
    ]
    sum_rows = await summary_repo.list_summaries_for_course(db, course.id)

    user_ts = datetime.now(UTC)
    user_msg = await chat_repo.create_message(
        db,
        course_id=course.id,
        user_id=user.id,
        role="user",
        content=data.message,
        sources=[],
        answered_from_course=True,
        generation_mode=None,
        created_at=user_ts,
    )
    course.last_studied_at = user_ts
    assistant_ts = max(datetime.now(UTC), user_ts + timedelta(microseconds=10))

    if not usable_tx_rows and not sum_rows:
        assistant_msg = await chat_repo.create_message(
            db,
            course_id=course.id,
            user_id=user.id,
            role="assistant",
            content=_NO_CONTENT_REPLY,
            sources=[],
            answered_from_course=False,
            generation_mode="none",
            created_at=assistant_ts,
        )
        await db.commit()
        return ChatAskResponse(
            user_message=_to_read(user_msg),
            assistant_message=_to_read(assistant_msg),
        )

    passages = await retrieve_course_passages(
        db,
        course_id=course.id,
        query=data.message,
        top_k=5,
        video_id=data.video_id,
        allow_cross_lingual_fallback=is_llm_configured(),
    )

    if not passages:
        assistant_msg = await chat_repo.create_message(
            db,
            course_id=course.id,
            user_id=user.id,
            role="assistant",
            content=_UNAVAILABLE_IN_COURSE_REPLY,
            sources=[],
            answered_from_course=False,
            generation_mode="none",
            created_at=assistant_ts,
        )
        await db.commit()
        return ChatAskResponse(
            user_message=_to_read(user_msg),
            assistant_message=_to_read(assistant_msg),
        )

    sources = _dedupe_sources(passages)
    answered_from_course = True
    generation_mode = "ai"

    context_blocks = [
        f"[Source {i}: Video {p.position + 1} - {p.video_title}"
        f"{_format_timestamp(p.start_seconds)} ({p.source_type})]\n{p.text}"
        for i, p in enumerate(passages, start=1)
    ]
    history_section = (
        "Recent Conversation:\n" + "\n".join(recent_turns) + "\n\n" if recent_turns else ""
    )
    prompt = (
        f"Course: {course.title}\n"
        f"{history_section}"
        f"Student Question: {data.message}\n\n"
        f"Course Excerpts:\n\n" + "\n\n".join(context_blocks)
    )

    try:
        llm_res = await generate_text(
            system_prompt=_CHAT_SYSTEM_PROMPT,
            user_prompt=prompt,
            json_mode=False,
            temperature=0.2,
        )
        answer_text = llm_res.text
        lower_ans = answer_text.lower()
        if (
            "not available in the course" in lower_ans
            or "not mentioned in the provided" in lower_ans
            or "does not contain information" in lower_ans
        ):
            answered_from_course = False
    except LLMNotConfiguredError:
        generation_mode = "demo"
        answer_text = _build_demo_answer(data.message, passages)
    except LLMProviderError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from None

    assistant_msg = await chat_repo.create_message(
        db,
        course_id=course.id,
        user_id=user.id,
        role="assistant",
        content=answer_text,
        sources=sources if answered_from_course else [],
        answered_from_course=answered_from_course,
        generation_mode=generation_mode,
        created_at=max(datetime.now(UTC), assistant_ts),
    )
    await db.commit()
    return ChatAskResponse(
        user_message=_to_read(user_msg),
        assistant_message=_to_read(assistant_msg),
    )
