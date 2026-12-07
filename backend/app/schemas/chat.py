"""Request and response schemas for Phase 7 (AI Course Assistant)."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class ChatSource(BaseModel):
    video_id: uuid.UUID
    video_title: str
    youtube_video_id: str
    position: int
    start_seconds: float | None = None
    source_type: str
    excerpt: str


class ChatMessageRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    course_id: uuid.UUID
    role: str
    content: str
    sources: list[ChatSource]
    answered_from_course: bool
    generation_mode: str | None
    created_at: datetime


class ChatAskRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    message: str = Field(min_length=1, max_length=2000)
    video_id: uuid.UUID | None = None


class ChatAskResponse(BaseModel):
    user_message: ChatMessageRead
    assistant_message: ChatMessageRead
