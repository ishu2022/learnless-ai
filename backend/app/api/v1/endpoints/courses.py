"""Course endpoints: add a YouTube playlist as a course, list, view, rename, delete.

Every route requires a signed-in user, and the service only ever returns that
user's own courses.
"""

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.dependencies import get_current_user
from app.db.session import get_db
from app.models.course import Course
from app.models.user import User
from app.models.video import Video
from app.repositories import course_repository
from app.schemas.course import (
    CourseCreateRequest,
    CourseDetailRead,
    CourseRead,
    CourseRenameRequest,
    SingleVideoImportRequest,
    VideoProgressUpdateRequest,
    VideoRead,
    YouTubePreviewRequest,
    YouTubePreviewResponse,
)
from app.services import course_service, transcript_service

router = APIRouter(prefix="/courses", tags=["courses"])


async def _detail(db: AsyncSession, course: Course, videos: list[Video]) -> CourseDetailRead:
    video_reads = await transcript_service.build_video_reads(db, course.id, videos)
    total = len(video_reads)
    completed = sum(1 for v in video_reads if v.is_completed)
    ready_tx = sum(1 for v in video_reads if v.has_transcript or v.status == "ready")
    summarized = sum(1 for v in video_reads if v.has_summary)
    course_read = course_service.course_to_read(
        course,
        {
            "total_videos": total,
            "completed_videos": completed,
            "ready_transcripts": ready_tx,
            "summarized_videos": summarized,
        },
    )
    return CourseDetailRead(**course_read.model_dump(), videos=video_reads)


@router.post("/preview-youtube", response_model=YouTubePreviewResponse)
async def preview_youtube(
    payload: YouTubePreviewRequest,
    current_user: User = Depends(get_current_user),
) -> YouTubePreviewResponse:
    """Preview metadata for a single YouTube video or playlist URL before importing."""
    _ = current_user
    return await course_service.preview_youtube_url(payload.url)


@router.post("/import-video", response_model=CourseDetailRead, status_code=status.HTTP_201_CREATED)
async def import_single_video(
    payload: SingleVideoImportRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CourseDetailRead:
    """Import a single YouTube video as a focused 1-video learning workspace."""
    course, videos = await course_service.import_single_video(db, current_user, payload)
    return await _detail(db, course, videos)


@router.post("", response_model=CourseDetailRead, status_code=status.HTTP_201_CREATED)
async def create_course(
    payload: CourseCreateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CourseDetailRead:
    """Save a YouTube playlist as a course and return it with its videos."""
    course, videos = await course_service.create_course(db, current_user, payload)
    return await _detail(db, course, videos)


@router.get("", response_model=list[CourseRead])
async def list_courses(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[CourseRead]:
    """The signed-in user's courses with progress stats, newest first."""
    return await course_service.list_courses_with_stats(db, current_user)


@router.get("/{course_id}", response_model=CourseDetailRead)
async def read_course(
    course_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CourseDetailRead:
    """One course with its videos in playlist order."""
    course, videos = await course_service.get_course_detail(db, current_user, course_id)
    return await _detail(db, course, videos)


@router.post("/{course_id}/videos", response_model=VideoRead, status_code=status.HTTP_201_CREATED)
async def add_video_to_course(
    course_id: uuid.UUID,
    payload: SingleVideoImportRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> VideoRead:
    """Add a single YouTube video to an existing course."""
    video = await course_service.add_video_to_course(db, current_user, course_id, payload)
    return (await transcript_service.build_video_reads(db, course_id, [video]))[0]


@router.patch("/{course_id}/videos/{video_id}/progress", response_model=VideoRead)
async def update_video_progress(
    course_id: uuid.UUID,
    video_id: uuid.UUID,
    payload: VideoProgressUpdateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> VideoRead:
    """Mark a video as completed or incomplete and update course progress."""
    video = await course_service.update_video_progress(
        db, current_user, course_id, video_id, is_completed=payload.is_completed
    )
    return (await transcript_service.build_video_reads(db, course_id, [video]))[0]


@router.patch("/{course_id}", response_model=CourseRead)
async def rename_course(
    course_id: uuid.UUID,
    payload: CourseRenameRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CourseRead:
    """Rename a course."""
    course = await course_service.rename_course(db, current_user, course_id, payload)
    stats_map = await course_repository.get_course_stats_map(db, [course.id])
    return course_service.course_to_read(course, stats_map.get(course.id))


@router.delete("/{course_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_course(
    course_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    """Delete a course and its videos."""
    await course_service.delete_course(db, current_user, course_id)