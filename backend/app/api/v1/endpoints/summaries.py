"""Phase 5 endpoints: AI summarization and structured notes."""

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.summary import (
    CourseSummaryBatchResponse,
    SummaryGenerateRequest,
    SummaryUpdateRequest,
    VideoSummaryRead,
)
from app.services import summary_service

router = APIRouter(prefix="/courses/{course_id}", tags=["summaries"])


@router.get("/summaries", response_model=list[VideoSummaryRead])
async def list_summaries(
    course_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[VideoSummaryRead]:
    """List saved video summaries and structured notes for a course."""
    return await summary_service.list_course_summaries(db, current_user, course_id)


@router.post("/summaries/generate", response_model=CourseSummaryBatchResponse)
async def generate_all_summaries(
    course_id: uuid.UUID,
    payload: SummaryGenerateRequest | None = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CourseSummaryBatchResponse:
    """Generate summaries for all videos with ready transcripts in the course."""
    req = payload or SummaryGenerateRequest()
    return await summary_service.generate_course_summaries(
        db, current_user, course_id, force=req.force
    )


@router.post("/videos/{video_id}/summary", response_model=VideoSummaryRead)
async def generate_one_summary(
    course_id: uuid.UUID,
    video_id: uuid.UUID,
    payload: SummaryGenerateRequest | None = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> VideoSummaryRead:
    """Generate or regenerate a summary for one video."""
    req = payload or SummaryGenerateRequest()
    return await summary_service.generate_video_summary(
        db, current_user, course_id, video_id, force=req.force
    )


@router.patch("/videos/{video_id}/summary", response_model=VideoSummaryRead)
async def update_video_summary(
    course_id: uuid.UUID,
    video_id: uuid.UUID,
    payload: SummaryUpdateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> VideoSummaryRead:
    """Create or update structured notes or short summary for a video."""
    return await summary_service.update_video_summary(
        db, current_user, course_id, video_id, payload
    )


@router.delete("/videos/{video_id}/summary", status_code=status.HTTP_204_NO_CONTENT)
async def delete_video_summary(
    course_id: uuid.UUID,
    video_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    """Delete saved summary/notes for a video."""
    await summary_service.delete_video_summary(db, current_user, course_id, video_id)
