"""Database access for the Course and Video tables.

Like user_repository, these functions never commit. The service layer commits
once at the end, so saving a course and all its videos is all-or-nothing.
"""

import uuid
from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.integrations.youtube import PlaylistVideo
from app.models.course import Course
from app.models.summary import VideoSummary
from app.models.transcript import Transcript
from app.models.video import Video, VideoStatus


async def get_course_by_playlist(
    db: AsyncSession, *, user_id: uuid.UUID, playlist_id: str
) -> Course | None:
    """Find this user's course for a playlist, or None. Used for the duplicate check."""
    result = await db.execute(
        select(Course).where(Course.user_id == user_id, Course.playlist_id == playlist_id)
    )
    return result.scalar_one_or_none()


async def get_course_for_user(
    db: AsyncSession, *, course_id: uuid.UUID, user_id: uuid.UUID
) -> Course | None:
    """Find a course only if it belongs to this user.

    A missing course and another user's course both give None, so the caller
    can return the same 404 for both and never reveal that a course exists.
    """
    result = await db.execute(
        select(Course).where(Course.id == course_id, Course.user_id == user_id)
    )
    return result.scalar_one_or_none()


async def list_courses_for_user(db: AsyncSession, user_id: uuid.UUID) -> list[Course]:
    """All of a user's courses, newest first."""
    result = await db.execute(
        select(Course)
        .where(Course.user_id == user_id)
        .order_by(Course.created_at.desc(), Course.id)
    )
    return list(result.scalars().all())


async def list_videos_for_course(db: AsyncSession, course_id: uuid.UUID) -> list[Video]:
    """A course's videos in playlist order."""
    result = await db.execute(
        select(Video).where(Video.course_id == course_id).order_by(Video.position)
    )
    return list(result.scalars().all())


async def get_video_for_course(
    db: AsyncSession, *, course_id: uuid.UUID, video_id: uuid.UUID
) -> Video | None:
    """Find a video belonging to the given course."""
    result = await db.execute(
        select(Video).where(Video.id == video_id, Video.course_id == course_id)
    )
    return result.scalar_one_or_none()


async def list_video_content_flags(
    db: AsyncSession, course_id: uuid.UUID
) -> tuple[set[uuid.UUID], set[uuid.UUID]]:
    """Return (video_ids_with_transcript, video_ids_with_summary) for a course."""
    t_rows = await db.execute(
        select(Transcript.video_id)
        .join(Video, Video.id == Transcript.video_id)
        .where(Video.course_id == course_id)
    )
    s_rows = await db.execute(
        select(VideoSummary.video_id)
        .join(Video, Video.id == VideoSummary.video_id)
        .where(Video.course_id == course_id)
    )
    return set(t_rows.scalars().all()), set(s_rows.scalars().all())


async def create_course(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
    title: str,
    playlist_id: str,
    playlist_url: str,
    thumbnail_url: str | None,
) -> Course:
    """Insert a course row and return it with id/timestamps populated."""
    course = Course(
        user_id=user_id,
        title=title,
        playlist_id=playlist_id,
        playlist_url=playlist_url,
        thumbnail_url=thumbnail_url,
    )
    db.add(course)
    await db.flush()
    await db.refresh(course)
    return course


async def create_videos(
    db: AsyncSession, *, course_id: uuid.UUID, videos: Sequence[PlaylistVideo]
) -> list[Video]:
    """Insert all of a course's videos in one go and return them in playlist order."""
    rows = [
        Video(
            course_id=course_id,
            position=video.position,
            youtube_video_id=video.youtube_video_id,
            title=video.title,
            duration_seconds=video.duration_seconds,
            thumbnail_url=video.thumbnail_url,
        )
        for video in videos
    ]
    db.add_all(rows)
    await db.flush()
    return rows


async def rename_course(db: AsyncSession, course: Course, title: str) -> Course:
    """Change a course's title."""
    course.title = title
    await db.flush()
    await db.refresh(course)
    return course


async def delete_course(db: AsyncSession, course: Course) -> None:
    """Delete a course. The database removes its videos too (ON DELETE CASCADE)."""
    await db.delete(course)
    await db.flush()


async def add_video_to_course(
    db: AsyncSession, *, course_id: uuid.UUID, video: PlaylistVideo
) -> Video:
    """Append a single video to an existing course at the next position."""
    max_pos = await db.scalar(
        select(func.coalesce(func.max(Video.position), -1)).where(Video.course_id == course_id)
    )
    next_pos = int(max_pos if max_pos is not None else -1) + 1
    row = Video(
        course_id=course_id,
        position=next_pos,
        youtube_video_id=video.youtube_video_id,
        title=video.title,
        duration_seconds=video.duration_seconds,
        thumbnail_url=video.thumbnail_url,
    )
    db.add(row)
    await db.flush()
    await db.refresh(row)
    return row


async def get_video_by_youtube_id(
    db: AsyncSession, *, course_id: uuid.UUID, youtube_video_id: str
) -> Video | None:
    result = await db.execute(
        select(Video).where(
            Video.course_id == course_id, Video.youtube_video_id == youtube_video_id
        )
    )
    return result.scalar_one_or_none()


async def get_course_stats_map(
    db: AsyncSession, course_ids: list[uuid.UUID]
) -> dict[uuid.UUID, dict[str, int]]:
    """Compute per-course video, completion, transcript, and summary counts."""
    if not course_ids:
        return {}

    stats: dict[uuid.UUID, dict[str, int]] = {
        cid: {
            "total_videos": 0,
            "completed_videos": 0,
            "ready_transcripts": 0,
            "summarized_videos": 0,
        }
        for cid in course_ids
    }

    video_rows = await db.execute(
        select(Video.id, Video.course_id, Video.status, Video.is_completed).where(
            Video.course_id.in_(course_ids)
        )
    )
    video_to_course: dict[uuid.UUID, uuid.UUID] = {}
    for vid, cid, status_val, is_comp in video_rows.all():
        video_to_course[vid] = cid
        entry = stats[cid]
        entry["total_videos"] += 1
        if is_comp:
            entry["completed_videos"] += 1
        if status_val == VideoStatus.READY.value:
            entry["ready_transcripts"] += 1

    if video_to_course:
        tx_rows = await db.execute(
            select(Transcript.video_id).where(Transcript.video_id.in_(video_to_course.keys()))
        )
        tx_courses_counted: set[uuid.UUID] = set()
        for (vid,) in tx_rows.all():
            cid = video_to_course[vid]
            if vid not in tx_courses_counted:
                tx_courses_counted.add(vid)

        # Prefer actual Transcript row count if larger than Video.status == 'ready'
        per_course_tx: dict[uuid.UUID, int] = {}
        for vid in tx_courses_counted:
            cid = video_to_course[vid]
            per_course_tx[cid] = per_course_tx.get(cid, 0) + 1
        for cid, count in per_course_tx.items():
            stats[cid]["ready_transcripts"] = max(stats[cid]["ready_transcripts"], count)

        sum_rows = await db.execute(
            select(VideoSummary.video_id).where(VideoSummary.video_id.in_(video_to_course.keys()))
        )
        for (vid,) in sum_rows.all():
            cid = video_to_course[vid]
            stats[cid]["summarized_videos"] += 1

    return stats