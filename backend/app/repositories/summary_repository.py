"""Database access for the VideoSummary table."""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.course import Course
from app.models.summary import VideoSummary
from app.models.video import Video


async def get_summary_by_video(db: AsyncSession, video_id: uuid.UUID) -> VideoSummary | None:
    result = await db.execute(select(VideoSummary).where(VideoSummary.video_id == video_id))
    return result.scalar_one_or_none()


async def list_summaries_for_course(
    db: AsyncSession, course_id: uuid.UUID
) -> list[tuple[Video, VideoSummary]]:
    """Return (Video, VideoSummary) pairs for a course in playlist order."""
    result = await db.execute(
        select(Video, VideoSummary)
        .join(VideoSummary, VideoSummary.video_id == Video.id)
        .where(Video.course_id == course_id)
        .order_by(Video.position)
    )
    return list(result.all())


async def list_summaries_for_user(
    db: AsyncSession, user_id: uuid.UUID
) -> list[tuple[Course, Video, VideoSummary]]:
    """Return all (Course, Video, VideoSummary) records owned by the user, newest first."""
    result = await db.execute(
        select(Course, Video, VideoSummary)
        .join(Video, Video.course_id == Course.id)
        .join(VideoSummary, VideoSummary.video_id == Video.id)
        .where(Course.user_id == user_id)
        .order_by(VideoSummary.updated_at.desc())
    )
    return list(result.all())


async def upsert_summary(
    db: AsyncSession,
    *,
    video_id: uuid.UUID,
    short_summary: str,
    detailed_summary: str,
    key_points: list[str],
    concepts: list[dict],
    structured_notes: str,
    generation_mode: str,
    model_name: str | None,
) -> VideoSummary:
    existing = await get_summary_by_video(db, video_id)
    if existing is not None:
        existing.short_summary = short_summary
        existing.detailed_summary = detailed_summary
        existing.key_points = key_points
        existing.concepts = concepts
        existing.structured_notes = structured_notes
        existing.generation_mode = generation_mode
        existing.model_name = model_name
        await db.flush()
        await db.refresh(existing)
        return existing

    row = VideoSummary(
        video_id=video_id,
        short_summary=short_summary,
        detailed_summary=detailed_summary,
        key_points=key_points,
        concepts=concepts,
        structured_notes=structured_notes,
        generation_mode=generation_mode,
        model_name=model_name,
    )
    db.add(row)
    await db.flush()
    await db.refresh(row)
    return row


async def delete_summary_by_video(db: AsyncSession, video_id: uuid.UUID) -> bool:
    existing = await get_summary_by_video(db, video_id)
    if existing is None:
        return False
    await db.delete(existing)
    await db.flush()
    return True
