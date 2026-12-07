"""Request and response shapes for courses and their videos."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class CourseCreateRequest(BaseModel):
    # The text is checked in detail by app.utils.youtube_url (which gives clear
    # messages). Here we only stop absurdly large input.
    playlist_url: str = Field(max_length=2048)


class SingleVideoImportRequest(BaseModel):
    video_url: str = Field(max_length=2048)
    title: str | None = Field(default=None, max_length=255)


class YouTubePreviewRequest(BaseModel):
    url: str = Field(max_length=2048)


class YouTubePreviewResponse(BaseModel):
    kind: str  # "video" | "playlist"
    youtube_id: str
    canonical_url: str
    title: str
    thumbnail_url: str | None
    duration_seconds: int | None = None
    video_count: int = 1


class VideoProgressUpdateRequest(BaseModel):
    is_completed: bool


class CourseRenameRequest(BaseModel):
    # Spaces around the title are removed, so a title of only spaces is rejected.
    model_config = ConfigDict(str_strip_whitespace=True)

    # Must match the Course.title column, String(255).
    title: str = Field(min_length=1, max_length=255)


class VideoRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    position: int  # 0-based position in the playlist
    youtube_video_id: str
    title: str
    duration_seconds: int | None
    thumbnail_url: str | None
    status: str
    transcript_error: str | None = None
    last_error_code: str | None = None
    has_transcript: bool = False
    has_summary: bool = False
    retry_count: int = 0
    max_retries: int = 5
    next_retry_at: datetime | None = None
    can_retry: bool = False
    retry_blocked_reason: str | None = None
    is_completed: bool = False
    completed_at: datetime | None = None


class CourseRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    playlist_id: str
    playlist_url: str
    thumbnail_url: str | None
    status: str
    status_message: str | None
    extraction_cooldown_until: datetime | None = None
    last_studied_at: datetime | None = None
    total_videos: int = 0
    completed_videos: int = 0
    ready_transcripts: int = 0
    summarized_videos: int = 0
    completion_percentage: float = 0.0
    created_at: datetime
    updated_at: datetime


class CourseDetailRead(CourseRead):
    """One course with its videos, in playlist order."""

    videos: list[VideoRead]