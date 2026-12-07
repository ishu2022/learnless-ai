"""Phase 4 endpoints: extracting, viewing, and retrying YouTube video transcripts."""

import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.transcript import (
    CourseTranscriptResult,
    ManualTranscriptRequest,
    TranscriptExtractRequest,
    TranscriptRead,
    VideoTranscriptRetryResponse,
)
from app.services import transcript_service

router = APIRouter(prefix="/courses/{course_id}", tags=["transcripts"])


@router.post("/transcripts/extract", response_model=CourseTranscriptResult)
async def extract_transcripts(
    course_id: uuid.UUID,
    payload: TranscriptExtractRequest | None = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CourseTranscriptResult:
    """Extract captions for all pending/failed videos in the course."""
    return await transcript_service.extract_course_transcripts(
        db, current_user, course_id, payload or TranscriptExtractRequest()
    )


@router.get("/videos/{video_id}/transcript", response_model=TranscriptRead)
async def read_video_transcript(
    course_id: uuid.UUID,
    video_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TranscriptRead:
    """Get the stored transcript for a video in an owned course."""
    transcript = await transcript_service.get_video_transcript(
        db, current_user, course_id, video_id
    )
    return TranscriptRead.model_validate(transcript)


@router.post("/videos/{video_id}/transcript/retry", response_model=VideoTranscriptRetryResponse)
async def retry_video_transcript(
    course_id: uuid.UUID,
    video_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> VideoTranscriptRetryResponse:
    """Retry transcript extraction for a single video."""
    return await transcript_service.retry_video_transcript(
        db, current_user, course_id, video_id
    )


@router.put("/videos/{video_id}/transcript", response_model=VideoTranscriptRetryResponse)
async def save_manual_transcript(
    course_id: uuid.UUID,
    video_id: uuid.UUID,
    payload: ManualTranscriptRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> VideoTranscriptRetryResponse:
    """Save a user-provided manual transcript for a video."""
    return await transcript_service.save_manual_transcript(
        db, current_user, course_id, video_id, payload
    )
