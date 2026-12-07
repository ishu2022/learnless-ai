"""Business logic for courses: add a playlist, list, view, rename, delete.

Follows auth_service: HTTPException for errors, and ONE commit at the end of
each operation, so saving a course and its videos is all-or-nothing.
"""

import uuid
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.integrations.youtube import (
    PlaylistNotAvailableError,
    PlaylistTooLargeError,
    VideoNotAvailableError,
    YouTubeUnavailableError,
    fetch_playlist,
    fetch_single_video,
)
from app.models.course import Course
from app.models.user import User
from app.models.video import Video
from app.repositories import course_repository as repo
from app.schemas.course import (
    CourseCreateRequest,
    CourseRead,
    CourseRenameRequest,
    SingleVideoImportRequest,
    YouTubePreviewResponse,
)
from app.utils.youtube_url import (
    PlaylistURLError,
    VideoURLError,
    detect_youtube_url_kind,
    parse_playlist_url,
    parse_video_url,
)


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


def course_to_read(course: Course, stats: dict[str, int] | None = None) -> CourseRead:
    s = stats or {}
    total = s.get("total_videos", 0)
    completed = s.get("completed_videos", 0)
    pct = round((completed / total) * 100.0, 1) if total > 0 else 0.0
    return CourseRead(
        id=course.id,
        title=course.title,
        playlist_id=course.playlist_id,
        playlist_url=course.playlist_url,
        thumbnail_url=course.thumbnail_url,
        status=course.status,
        status_message=course.status_message,
        extraction_cooldown_until=course.extraction_cooldown_until,
        last_studied_at=course.last_studied_at,
        total_videos=total,
        completed_videos=completed,
        ready_transcripts=s.get("ready_transcripts", 0),
        summarized_videos=s.get("summarized_videos", 0),
        completion_percentage=pct,
        created_at=course.created_at,
        updated_at=course.updated_at,
    )


async def list_courses_with_stats(db: AsyncSession, user: User) -> list[CourseRead]:
    courses = await repo.list_courses_for_user(db, user.id)
    stats_map = await repo.get_course_stats_map(db, [c.id for c in courses])
    return [course_to_read(c, stats_map.get(c.id)) for c in courses]


async def preview_youtube_url(raw_url: str) -> YouTubePreviewResponse:
    """Validate and preview a single YouTube video or playlist before importing."""
    kind = detect_youtube_url_kind(raw_url)
    if kind == "playlist":
        try:
            parsed_pl = parse_playlist_url(raw_url)
        except PlaylistURLError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None
        try:
            playlist = await fetch_playlist(parsed_pl.playlist_id)
        except (PlaylistNotAvailableError, PlaylistTooLargeError) as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None
        except YouTubeUnavailableError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
            ) from None
        return YouTubePreviewResponse(
            kind="playlist",
            youtube_id=parsed_pl.playlist_id,
            canonical_url=parsed_pl.playlist_url,
            title=playlist.title,
            thumbnail_url=playlist.thumbnail_url,
            duration_seconds=sum(v.duration_seconds or 0 for v in playlist.videos) or None,
            video_count=len(playlist.videos),
        )

    try:
        parsed_vid = parse_video_url(raw_url)
    except VideoURLError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    try:
        video = await fetch_single_video(parsed_vid.video_id)
    except VideoNotAvailableError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    except YouTubeUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from None
    return YouTubePreviewResponse(
        kind="video",
        youtube_id=parsed_vid.video_id,
        canonical_url=parsed_vid.video_url,
        title=video.title,
        thumbnail_url=video.thumbnail_url,
        duration_seconds=video.duration_seconds,
        video_count=1,
    )


async def import_single_video(
    db: AsyncSession, user: User, data: SingleVideoImportRequest
) -> tuple[Course, list[Video]]:
    """Import a single YouTube video as a focused 1-video learning workspace."""
    user_id = user.id
    try:
        parsed = parse_video_url(data.video_url)
    except VideoURLError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None

    synthetic_playlist_id = f"video:{parsed.video_id}"
    if await repo.get_course_by_playlist(db, user_id=user_id, playlist_id=synthetic_playlist_id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already imported this video as a workspace.",
        )

    try:
        video_data = await fetch_single_video(parsed.video_id)
    except VideoNotAvailableError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    except YouTubeUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from None

    course_title = (data.title or "").strip() or video_data.title
    try:
        course = await repo.create_course(
            db,
            user_id=user_id,
            title=course_title[:255],
            playlist_id=synthetic_playlist_id,
            playlist_url=parsed.video_url,
            thumbnail_url=video_data.thumbnail_url,
        )
        videos = await repo.create_videos(db, course_id=course.id, videos=[video_data])
        await db.commit()
    except IntegrityError:
        await db.rollback()
        if await repo.get_course_by_playlist(
            db, user_id=user_id, playlist_id=synthetic_playlist_id
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You have already imported this video as a workspace.",
            ) from None
        raise

    return course, videos


async def add_video_to_course(
    db: AsyncSession, user: User, course_id: uuid.UUID, data: SingleVideoImportRequest
) -> Video:
    """Add a single YouTube video to an existing owned course."""
    course = await _get_owned_course(db, course_id, user.id)
    try:
        parsed = parse_video_url(data.video_url)
    except VideoURLError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None

    existing = await repo.get_video_by_youtube_id(
        db, course_id=course.id, youtube_video_id=parsed.video_id
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This video is already in the course.",
        )

    try:
        video_data = await fetch_single_video(parsed.video_id)
    except VideoNotAvailableError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    except YouTubeUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from None

    if data.title and data.title.strip():
        from app.integrations.youtube import PlaylistVideo

        video_data = PlaylistVideo(
            position=0,
            youtube_video_id=video_data.youtube_video_id,
            title=data.title.strip()[:255],
            thumbnail_url=video_data.thumbnail_url,
            duration_seconds=video_data.duration_seconds,
        )

    row = await repo.add_video_to_course(db, course_id=course.id, video=video_data)
    course.last_studied_at = datetime.now(UTC)
    await db.commit()
    return row


async def update_video_progress(
    db: AsyncSession,
    user: User,
    course_id: uuid.UUID,
    video_id: uuid.UUID,
    *,
    is_completed: bool,
) -> Video:
    """Mark a video completed or incomplete and update course last_studied_at."""
    course = await _get_owned_course(db, course_id, user.id)
    video = await repo.get_video_for_course(db, course_id=course.id, video_id=video_id)
    if video is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")

    now = datetime.now(UTC)
    video.is_completed = is_completed
    video.completed_at = now if is_completed else None
    course.last_studied_at = now
    await db.commit()
    await db.refresh(video)
    return video