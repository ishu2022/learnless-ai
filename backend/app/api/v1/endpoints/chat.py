"""Phase 7 endpoints: Course-scoped AI Assistant chat and history."""

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.chat import ChatAskRequest, ChatAskResponse, ChatMessageRead
from app.services import chat_service

router = APIRouter(prefix="/courses/{course_id}/chat", tags=["chat"])


@router.get("", response_model=list[ChatMessageRead])
async def get_chat_history(
    course_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[ChatMessageRead]:
    """Get persisted chat history for an owned course."""
    return await chat_service.list_chat_history(db, current_user, course_id)


@router.post("", response_model=ChatAskResponse, status_code=status.HTTP_201_CREATED)
async def ask_assistant(
    course_id: uuid.UUID,
    payload: ChatAskRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ChatAskResponse:
    """Ask a question answered strictly from the course's transcripts and summaries."""
    return await chat_service.ask_course_assistant(db, current_user, course_id, payload)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
async def clear_chat_history(
    course_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    """Delete chat history for an owned course."""
    await chat_service.clear_chat_history(db, current_user, course_id)
