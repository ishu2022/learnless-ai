"""Database access for course assistant ChatMessage history."""

import uuid
from datetime import datetime

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.chat_message import ChatMessage


async def list_messages_for_course(
    db: AsyncSession, *, course_id: uuid.UUID, user_id: uuid.UUID
) -> list[ChatMessage]:
    result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.course_id == course_id, ChatMessage.user_id == user_id)
        .order_by(ChatMessage.created_at.asc(), ChatMessage.id.asc())
    )
    return list(result.scalars().all())


async def create_message(
    db: AsyncSession,
    *,
    course_id: uuid.UUID,
    user_id: uuid.UUID,
    role: str,
    content: str,
    sources: list[dict],
    answered_from_course: bool,
    generation_mode: str | None,
    created_at: datetime | None = None,
) -> ChatMessage:
    msg = ChatMessage(
        course_id=course_id,
        user_id=user_id,
        role=role,
        content=content,
        sources=sources,
        answered_from_course=answered_from_course,
        generation_mode=generation_mode,
    )
    if created_at is not None:
        msg.created_at = created_at
    db.add(msg)
    await db.flush()
    await db.refresh(msg)
    return msg


async def delete_messages_for_course(
    db: AsyncSession, *, course_id: uuid.UUID, user_id: uuid.UUID
) -> None:
    await db.execute(
        delete(ChatMessage).where(
            ChatMessage.course_id == course_id, ChatMessage.user_id == user_id
        )
    )
    await db.flush()
