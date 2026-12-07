"""Request and response schemas for Phase 5 (AI Summarization)."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class ConceptItem(BaseModel):
    term: str
    definition: str


class VideoSummaryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    video_id: uuid.UUID
    video_title: str | None = None
    video_position: int | None = None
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


class CourseSummaryBatchResponse(BaseModel):
    generated_count: int
    skipped_count: int
    failed_count: int
    errors: list[str]
    summaries: list[VideoSummaryRead]
