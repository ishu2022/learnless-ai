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
from app.schemas.course import (
    CourseCreateRequest,
    CourseDetailRead,
    CourseRead,
    CourseRenameRequest,
)
from app.services import course_service, transcript_service

router = APIRouter(prefix="/courses", tags=["courses"])


async def _detail(db: AsyncSession, course: Course, videos: list[Video]) -> CourseDetailRead:
    video_reads = await transcript_service.build_video_reads(db, course.id, videos)
    return CourseDetailRead(
        **CourseRead.model_validate(course).model_dump(),
        videos=video_reads,
    )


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
    """The signed-in user's courses, newest first."""
    courses = await course_service.list_courses(db, current_user)
    return [CourseRead.model_validate(c) for c in courses]


@router.get("/{course_id}", response_model=CourseDetailRead)
async def read_course(
    course_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CourseDetailRead:
    """One course with its videos in playlist order."""
    course, videos = await course_service.get_course_detail(db, current_user, course_id)
    return await _detail(db, course, videos)


@router.patch("/{course_id}", response_model=CourseRead)
async def rename_course(
    course_id: uuid.UUID,
    payload: CourseRenameRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CourseRead:
    """Rename a course."""
    course = await course_service.rename_course(db, current_user, course_id, payload)
    return CourseRead.model_validate(course)


@router.delete("/{course_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_course(
    course_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    """Delete a course and its videos."""
    await course_service.delete_course(db, current_user, course_id)