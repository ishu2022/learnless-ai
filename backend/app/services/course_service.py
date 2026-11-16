"""Business logic for courses: add a playlist, list, view, rename, delete.

Follows auth_service: HTTPException for errors, and ONE commit at the end of
each operation, so saving a course and its videos is all-or-nothing.
"""

import uuid

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.integrations.youtube import (
    PlaylistNotAvailableError,
    PlaylistTooLargeError,
    YouTubeUnavailableError,
    fetch_playlist,
)
from app.models.course import Course
from app.models.user import User
from app.models.video import Video
from app.repositories import course_repository as repo
from app.schemas.course import CourseCreateRequest, CourseRenameRequest
from app.utils.youtube_url import PlaylistURLError, parse_playlist_url


def _duplicate_error() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail="You have already saved this playlist as a course.",
    )


def _not_found_error() -> HTTPException:
    # Same error for "does not exist" and "belongs to someone else".
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")


async def _get_owned_course(db: AsyncSession, course_id: uuid.UUID, user_id: uuid.UUID) -> Course:
    course = await repo.get_course_for_user(db, course_id=course_id, user_id=user_id)
    if course is None:
        raise _not_found_error()
    return course


async def create_course(
    db: AsyncSession, user: User, data: CourseCreateRequest
) -> tuple[Course, list[Video]]:
    """Save a YouTube playlist as a course.

    422: bad link, or playlist private/deleted/missing/too large
    409: this user already saved the playlist
    503: YouTube or our API key is not working (details are only in the logs)
    """
    # Read the id now: after a rollback, the user object can no longer be read safely.
    user_id = user.id

    try:
        parsed = parse_playlist_url(data.playlist_url)
    except PlaylistURLError as exc:
        raise HTTPException(
            status_code=422, detail=str(exc)
        ) from None

    # Check for a duplicate BEFORE calling YouTube, so we don't spend quota on it.
    if await repo.get_course_by_playlist(db, user_id=user_id, playlist_id=parsed.playlist_id):
        raise _duplicate_error()

    try:
        playlist = await fetch_playlist(parsed.playlist_id)
    except (PlaylistNotAvailableError, PlaylistTooLargeError) as exc:
        raise HTTPException(
            status_code=422, detail=str(exc)
        ) from None
    except YouTubeUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from None

    try:
        course = await repo.create_course(
            db,
            user_id=user_id,
            title=playlist.title,
            playlist_id=parsed.playlist_id,
            playlist_url=parsed.playlist_url,
            thumbnail_url=playlist.thumbnail_url,
        )
        videos = await repo.create_videos(db, course_id=course.id, videos=playlist.videos)
        await db.commit()
    except IntegrityError:
        await db.rollback()
        # Two requests for the same playlist can pass the check above at the same
        # moment. If that is what happened, answer 409. Anything else is unexpected:
        # re-raise it, and the global handler logs it and returns a generic 500.
        if await repo.get_course_by_playlist(db, user_id=user_id, playlist_id=parsed.playlist_id):
            raise _duplicate_error() from None
        raise

    return course, sorted(videos, key=lambda v: v.position)


async def list_courses(db: AsyncSession, user: User) -> list[Course]:
    """The signed-in user's courses, newest first."""
    return await repo.list_courses_for_user(db, user.id)


async def get_course_detail(
    db: AsyncSession, user: User, course_id: uuid.UUID
) -> tuple[Course, list[Video]]:
    """One of the user's courses with its videos in playlist order. 404 if not theirs."""
    course = await _get_owned_course(db, course_id, user.id)
    videos = await repo.list_videos_for_course(db, course.id)
    return course, videos


async def rename_course(
    db: AsyncSession, user: User, course_id: uuid.UUID, data: CourseRenameRequest
) -> Course:
    """Rename one of the user's courses. 404 if not theirs."""
    course = await _get_owned_course(db, course_id, user.id)
    await repo.rename_course(db, course, data.title)
    await db.commit()
    return course


async def delete_course(db: AsyncSession, user: User, course_id: uuid.UUID) -> None:
    """Delete one of the user's courses and its videos. 404 if not theirs."""
    course = await _get_owned_course(db, course_id, user.id)
    await repo.delete_course(db, course)
    await db.commit()