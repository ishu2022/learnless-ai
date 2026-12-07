"""Database access for the Transcript table."""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.transcript import Transcript
from app.models.video import Video


async def get_transcript_by_video(db: AsyncSession, video_id: uuid.UUID) -> Transcript | None:
    result = await db.execute(select(Transcript).where(Transcript.video_id == video_id))
    return result.scalar_one_or_none()


async def list_transcripts_for_course(
    db: AsyncSession, course_id: uuid.UUID
) -> list[tuple[Video, Transcript]]:
    """Return (Video, Transcript) pairs for a course in playlist order."""
    result = await db.execute(
        select(Video, Transcript)
        .join(Transcript, Transcript.video_id == Video.id)
        .where(Video.course_id == course_id)
        .order_by(Video.position)
    )
    return list(result.all())


async def upsert_transcript(
    db: AsyncSession,
    *,
    video_id: uuid.UUID,
    language: str | None,
    is_auto_generated: bool,
    full_text: str,
    segments: list[dict],
    word_count: int,
) -> Transcript:
    """Create or replace a video's transcript row."""
    existing = await get_transcript_by_video(db, video_id)
    if existing is not None:
        existing.language = language
        existing.is_auto_generated = is_auto_generated
        existing.full_text = full_text
        existing.segments = segments
        existing.word_count = word_count
        await db.flush()
        await db.refresh(existing)
        return existing

    transcript = Transcript(
        video_id=video_id,
        language=language,
        is_auto_generated=is_auto_generated,
        full_text=full_text,
        segments=segments,
        word_count=word_count,
    )
    db.add(transcript)
    await db.flush()
    await db.refresh(transcript)
    return transcript
