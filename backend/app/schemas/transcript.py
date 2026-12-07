"""Request and response schemas for Phase 4 (Video Transcript Extraction)."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.schemas.course import VideoRead


class TranscriptSegment(BaseModel):
    text: str
    start: float
    duration: float


class TranscriptRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    video_id: uuid.UUID
    language: str | None
    is_auto_generated: bool
    full_text: str
    segments: list[TranscriptSegment]
    word_count: int
    created_at: datetime
    updated_at: datetime


class TranscriptExtractRequest(BaseModel):
    force: bool = False
    video_ids: list[uuid.UUID] | None = None


class CourseTranscriptResult(BaseModel):
    course_id: uuid.UUID
    course_status: str
    status_message: str | None
    processed_count: int
    ready_count: int
    no_transcript_count: int
    rate_limited_count: int = 0
    failed_count: int
    unavailable_count: int = 0
    rate_limited: bool = False
    extraction_cooldown_until: datetime | None = None
    videos: list[VideoRead]


class VideoTranscriptRetryResponse(BaseModel):
    video: VideoRead
    transcript: TranscriptRead | None
    extraction_cooldown_until: datetime | None = None
