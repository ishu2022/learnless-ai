"""Request and response schemas for Phase 5 (AI Summarization)."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class ConceptItem(BaseModel):
    term: str
    definition: str


class VideoSummaryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    video_id: uuid.UUID
    course_id: uuid.UUID | None = None
    course_title: str | None = None
    video_title: str | None = None
    video_position: int | None = None
    youtube_video_id: str | None = None
    short_summary: str
    detailed_summary: str
    key_points: list[str]
    concepts: list[ConceptItem]
    structured_notes: str
    generation_mode: str
    model_name: str | None
    created_at: datetime
    updated_at: datetime


class SummaryGenerateRequest(BaseModel):
    force: bool = False


class SummaryUpdateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    short_summary: str | None = Field(default=None, min_length=1, max_length=4000)
    structured_notes: str | None = Field(default=None, min_length=1, max_length=50000)


class CourseSummaryBatchResponse(BaseModel):
    generated_count: int
    skipped_count: int
    failed_count: int
    errors: list[str]
    summaries: list[VideoSummaryRead]
