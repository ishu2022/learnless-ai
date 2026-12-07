"""Business logic for Phase 4: safe, paced extraction, storage, and retry of transcripts."""

import asyncio
import logging
import math
import uuid
from datetime import UTC, datetime, timedelta

import requests
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.integrations.redis_client import get_redis
from app.integrations.transcripts import (
    TranscriptData,
    TranscriptFetchError,
    TranscriptNotAvailableError,
    TranscriptRateLimitedError,
    TranscriptVideoUnavailableError,
    fetch_transcript,
)
from app.models.course import Course, CourseStatus
from app.models.transcript import Transcript
from app.models.user import User
from app.models.video import Video, VideoStatus
from app.repositories import course_repository as course_repo
from app.repositories import transcript_repository as transcript_repo
from app.schemas.course import VideoRead
from app.schemas.transcript import (
    CourseTranscriptResult,
    ManualTranscriptRequest,
    TranscriptExtractRequest,
    TranscriptRead,
    VideoTranscriptRetryResponse,
)

logger = logging.getLogger(__name__)

_UNAVAILABLE_TITLES = {"unavailable video", "private video", "deleted video"}
_REDIS_COOLDOWN_KEY = "learnless:youtube:transcript_cooldown_until"

# In-process locks & fallback cooldown state (mirrored to Redis when available).
_active_course_jobs: set[uuid.UUID] = set()
_active_video_jobs: set[uuid.UUID] = set()
_memory_global_cooldown_until: datetime | None = None


async def reset_runtime_state() -> None:
    """Clear in-process locks and Redis/memory cooldown state (intended for tests)."""
    global _memory_global_cooldown_until
    _active_course_jobs.clear()
    _active_video_jobs.clear()
    _memory_global_cooldown_until = None
    try:
        await get_redis().delete(_REDIS_COOLDOWN_KEY)
    except Exception:
        pass


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


async def _get_global_cooldown_until() -> datetime | None:
    global _memory_global_cooldown_until
    now = _utcnow()

    try:
        raw = await get_redis().get(_REDIS_COOLDOWN_KEY)
        if raw is not None:
            parsed = _ensure_utc(datetime.fromisoformat(raw.decode("utf-8")))
            if parsed and parsed > now:
                _memory_global_cooldown_until = parsed
                return parsed
    except Exception:
        pass

    mem = _ensure_utc(_memory_global_cooldown_until)
    if mem and mem > now:
        return mem
    _memory_global_cooldown_until = None
    return None


async def _set_global_cooldown(seconds: int) -> datetime:
    global _memory_global_cooldown_until
    until = _utcnow() + timedelta(seconds=max(1, seconds))
    _memory_global_cooldown_until = until
    try:
        await get_redis().set(
            _REDIS_COOLDOWN_KEY,
            until.isoformat(),
            ex=max(1, seconds),
        )
    except Exception:
        pass
    return until


def _seconds_remaining(until: datetime | None, now: datetime) -> int:
    utc_until = _ensure_utc(until)
    if utc_until is None or utc_until <= now:
        return 0
    return max(1, math.ceil((utc_until - now).total_seconds()))


def _course_not_found() -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")


def _video_not_found() -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")


async def _get_owned_course(db: AsyncSession, course_id: uuid.UUID, user_id: uuid.UUID) -> Course:
    course = await course_repo.get_course_for_user(db, course_id=course_id, user_id=user_id)
    if course is None:
        raise _course_not_found()
    return course


def _is_youtube_unavailable(video: Video) -> bool:
    return (
        video.status == VideoStatus.UNAVAILABLE.value
        or video.title.strip().lower() in _UNAVAILABLE_TITLES
    )


def _recompute_course_status(course: Course, videos: list[Video]) -> None:
    if not videos:
        course.status = CourseStatus.READY.value
        course.status_message = "No videos in playlist."
        return

    counts: dict[str, int] = {}
    for v in videos:
        counts[v.status] = counts.get(v.status, 0) + 1

    ready = counts.get(VideoStatus.READY.value, 0)
    processing = counts.get(VideoStatus.PROCESSING.value, 0)
    pending = counts.get(VideoStatus.PENDING.value, 0)
    no_tx = counts.get(VideoStatus.NO_TRANSCRIPT.value, 0)
    unavail = counts.get(VideoStatus.UNAVAILABLE.value, 0)
    rate_limited = counts.get(VideoStatus.RATE_LIMITED.value, 0)
    failed = counts.get(VideoStatus.FAILED.value, 0)

    if processing > 0:
        course.status = CourseStatus.PROCESSING.value
    elif pending == len(videos):
        course.status = CourseStatus.PENDING.value
    elif ready == len(videos):
        course.status = CourseStatus.READY.value
    elif ready > 0:
        course.status = CourseStatus.PARTIAL.value
    elif (failed + rate_limited) > 0 and (no_tx + unavail + pending) == 0:
        course.status = CourseStatus.FAILED.value
    else:
        course.status = CourseStatus.PARTIAL.value

    parts = [
        f"{ready} ready",
        f"{no_tx + unavail} no transcript",
    ]
    if rate_limited > 0:
        parts.append(f"{rate_limited} rate limited")
    parts.append(f"{failed} failed")
    parts.append(f"{pending} pending")
    course.status_message = ", ".join(parts)


def _evaluate_retry_eligibility(
    video: Video,
    *,
    now: datetime,
    global_cooldown_until: datetime | None,
    max_retries: int,
) -> tuple[bool, datetime | None, str | None]:
    """Return (can_retry, effective_next_retry_at, blocked_reason)."""
    if video.status == VideoStatus.READY.value:
        return False, None, "Transcript is already ready."
    if video.status == VideoStatus.PROCESSING.value:
        return False, None, "Transcript extraction is currently in progress."
    if video.status == VideoStatus.NO_TRANSCRIPT.value:
        return False, None, "No captions are available on YouTube for this video."
    if video.status == VideoStatus.UNAVAILABLE.value:
        return False, None, "This video is unavailable on YouTube."

    if video.retry_count >= max_retries:
        return (
            False,
            None,
            f"Maximum retry limit ({max_retries}) reached for this video.",
        )

    v_next = _ensure_utc(video.next_retry_at)
    g_next = _ensure_utc(global_cooldown_until)
    candidates = [dt for dt in (v_next, g_next) if dt is not None and dt > now]
    effective_until = max(candidates) if candidates else None

    if effective_until is not None:
        wait_sec = _seconds_remaining(effective_until, now)
        if g_next is not None and g_next >= (v_next or g_next):
            reason = (
                f"YouTube is temporarily limiting caption requests. "
                f"Retry available in {wait_sec}s."
            )
        else:
            reason = f"Retry cooling down. Available in {wait_sec}s."
        return False, effective_until, reason

    return True, None, None


async def build_video_reads(
    db: AsyncSession, course_id: uuid.UUID, videos: list[Video]
) -> list[VideoRead]:
    """Serialize videos with transcript/summary flags and server-evaluated retry eligibility."""
    settings = get_settings()
    transcript_ids, summary_ids = await course_repo.list_video_content_flags(db, course_id)
    now = _utcnow()
    global_cooldown = await _get_global_cooldown_until()

    reads: list[VideoRead] = []
    for v in videos:
        can_retry, next_retry_at, blocked_reason = _evaluate_retry_eligibility(
            v,
            now=now,
            global_cooldown_until=global_cooldown,
            max_retries=settings.transcript_max_retries,
        )
        reads.append(
            VideoRead(
                id=v.id,
                position=v.position,
                youtube_video_id=v.youtube_video_id,
                title=v.title,
                duration_seconds=v.duration_seconds,
                thumbnail_url=v.thumbnail_url,
                status=v.status,
                transcript_error=v.transcript_error,
                last_error_code=v.last_error_code,
                has_transcript=v.id in transcript_ids,
                has_summary=v.id in summary_ids,
                retry_count=v.retry_count,
                max_retries=settings.transcript_max_retries,
                next_retry_at=next_retry_at,
                can_retry=can_retry,
                retry_blocked_reason=blocked_reason,
                is_completed=v.is_completed,
                completed_at=v.completed_at,
            )
        )
    return reads


async def _call_fetch(
    youtube_video_id: str, session: requests.Session | None
) -> TranscriptData:
    """Call fetch_transcript while tolerating 1-arg test monkeypatches."""
    try:
        return await fetch_transcript(youtube_video_id, http_client=session)
    except TypeError:
        return await fetch_transcript(youtube_video_id)


async def _fetch_with_backoff(
    youtube_video_id: str, session: requests.Session | None
) -> TranscriptData:
    """Retry ONLY transient TranscriptFetchError with exponential backoff."""
    settings = get_settings()
    max_transient_retries = max(0, settings.transcript_transient_retries)
    base_delay = max(0.0, settings.transcript_backoff_base_seconds)
    max_delay = max(base_delay, settings.transcript_backoff_max_seconds)

    attempt = 0
    while True:
        try:
            return await _call_fetch(youtube_video_id, session)
        except (
            TranscriptNotAvailableError,
            TranscriptVideoUnavailableError,
            TranscriptRateLimitedError,
        ):
            raise
        except TranscriptFetchError:
            if attempt >= max_transient_retries:
                raise
            delay = min(max_delay, base_delay * (2**attempt)) if base_delay > 0 else 0.0
            attempt += 1
            if delay > 0:
                await asyncio.sleep(delay)


def _compute_video_retry_until(retry_count: int) -> datetime | None:
    settings = get_settings()
    base = max(0, settings.transcript_video_retry_cooldown_seconds)
    if base == 0:
        return None
    delay = min(600, base * (2 ** max(0, retry_count - 1)))
    return _utcnow() + timedelta(seconds=delay)


async def _apply_fetch_outcome(
    db: AsyncSession,
    video: Video,
    outcome: TranscriptData | Exception,
    *,
    had_existing_transcript: bool,
    rate_limit_cooldown_until: datetime | None = None,
) -> Transcript | None:
    if isinstance(outcome, TranscriptData):
        transcript = await transcript_repo.upsert_transcript(
            db,
            video_id=video.id,
            language=outcome.language,
            is_auto_generated=outcome.is_auto_generated,
            full_text=outcome.full_text,
            segments=[
                {"text": s.text, "start": s.start, "duration": s.duration}
                for s in outcome.segments
            ],
            word_count=outcome.word_count,
        )
        video.status = VideoStatus.READY.value
        video.transcript_error = None
        video.last_error_code = None
        video.debug_error = None
        video.retry_count = 0
        video.next_retry_at = None
        await db.flush()
        return transcript

    # Preserve previously extracted transcripts: never overwrite a ready transcript with an error.
    if had_existing_transcript:
        video.status = VideoStatus.READY.value
        video.transcript_error = None
        video.last_error_code = None
        await db.flush()
        return await transcript_repo.get_transcript_by_video(db, video.id)

    if isinstance(outcome, TranscriptNotAvailableError):
        video.status = VideoStatus.NO_TRANSCRIPT.value
        video.transcript_error = str(outcome)
        video.last_error_code = "no_transcript"
        video.debug_error = outcome.debug_detail
        video.next_retry_at = None
        await db.flush()
        return None

    if isinstance(outcome, TranscriptVideoUnavailableError):
        video.status = VideoStatus.UNAVAILABLE.value
        video.transcript_error = str(outcome)
        video.last_error_code = "unavailable"
        video.debug_error = outcome.debug_detail
        video.next_retry_at = None
        await db.flush()
        return None

    if isinstance(outcome, TranscriptRateLimitedError):
        video.status = VideoStatus.RATE_LIMITED.value
        video.transcript_error = str(outcome)
        video.last_error_code = "rate_limited"
        video.debug_error = outcome.debug_detail
        video.retry_count += 1
        video.next_retry_at = rate_limit_cooldown_until or _compute_video_retry_until(
            video.retry_count
        )
        await db.flush()
        return None

    if isinstance(outcome, TranscriptFetchError):
        video.status = VideoStatus.FAILED.value
        video.transcript_error = str(outcome)
        video.last_error_code = "fetch_error"
        video.debug_error = outcome.debug_detail
        video.retry_count += 1
        video.next_retry_at = _compute_video_retry_until(video.retry_count)
        await db.flush()
        return None

    video.status = VideoStatus.FAILED.value
    video.transcript_error = "Unexpected error during transcript extraction."
    video.last_error_code = "unexpected_error"
    video.debug_error = type(outcome).__name__
    video.retry_count += 1
    video.next_retry_at = _compute_video_retry_until(video.retry_count)
    await db.flush()
    return None


async def extract_course_transcripts(
    db: AsyncSession,
    user: User,
    course_id: uuid.UUID,
    data: TranscriptExtractRequest,
) -> CourseTranscriptResult:
    """Sequentially extract transcripts with pacing, cooldowns, and rate-limit pause."""
    settings = get_settings()
    course = await _get_owned_course(db, course_id, user.id)

    if course.id in _active_course_jobs:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Transcript extraction is already running for this course.",
        )

    now = _utcnow()
    global_cooldown = await _get_global_cooldown_until()
    course_cooldown = _ensure_utc(course.extraction_cooldown_until)
    active_cooldowns = [dt for dt in (global_cooldown, course_cooldown) if dt and dt > now]
    if active_cooldowns:
        until = max(active_cooldowns)
        wait_sec = _seconds_remaining(until, now)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"YouTube caption extraction is cooling down. "
                f"Please wait {wait_sec} second(s) before trying again."
            ),
        )

    videos = await course_repo.list_videos_for_course(db, course.id)
    if any(v.status == VideoStatus.PROCESSING.value for v in videos):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Transcript extraction is already in progress for a video in this course.",
        )

    existing_tx_ids, _ = await course_repo.list_video_content_flags(db, course.id)
    requested_ids = set(data.video_ids) if data.video_ids else None

    targets: list[Video] = []
    prior_states: dict[uuid.UUID, tuple[str, str | None]] = {}

    for video in videos:
        if requested_ids is not None and video.id not in requested_ids:
            continue

        if _is_youtube_unavailable(video):
            if video.id not in existing_tx_ids:
                video.status = VideoStatus.UNAVAILABLE.value
                video.transcript_error = (
                    "This video is private, deleted, or unavailable on YouTube."
                )
                video.last_error_code = "unavailable"
            continue

        # Preserve already-ready transcripts unless force=True, and never auto-recheck no_transcript
        if not data.force and (
            video.id in existing_tx_ids or video.status == VideoStatus.READY.value
        ):
            continue
        if not data.force and video.status == VideoStatus.NO_TRANSCRIPT.value:
            continue
        if video.retry_count >= settings.transcript_max_retries and not data.force:
            continue
        if video.id in _active_video_jobs:
            continue

        if video.status in (
            VideoStatus.PENDING.value,
            VideoStatus.FAILED.value,
            VideoStatus.RATE_LIMITED.value,
        ) or (data.force and video.status == VideoStatus.READY.value):
            prior_states[video.id] = (video.status, video.transcript_error)
            video.status = VideoStatus.PROCESSING.value
            video.transcript_error = None
            targets.append(video)

    if not targets:
        _recompute_course_status(course, videos)
        await db.commit()
        video_reads = await build_video_reads(db, course.id, videos)
        return CourseTranscriptResult(
            course_id=course.id,
            course_status=course.status,
            status_message=course.status_message,
            processed_count=0,
            ready_count=sum(1 for v in videos if v.status == VideoStatus.READY.value),
            no_transcript_count=sum(
                1 for v in videos if v.status == VideoStatus.NO_TRANSCRIPT.value
            ),
            rate_limited_count=sum(
                1 for v in videos if v.status == VideoStatus.RATE_LIMITED.value
            ),
            failed_count=sum(1 for v in videos if v.status == VideoStatus.FAILED.value),
            unavailable_count=sum(
                1 for v in videos if v.status == VideoStatus.UNAVAILABLE.value
            ),
            rate_limited=False,
            extraction_cooldown_until=course.extraction_cooldown_until,
            videos=video_reads,
        )

    _active_course_jobs.add(course.id)
    for v in targets:
        _active_video_jobs.add(v.id)

    rate_limited_triggered = False
    processed_count = 0
    session = requests.Session()
    try:
        _recompute_course_status(course, videos)
        await db.commit()

        delay = max(0.0, settings.transcript_request_delay_seconds)
        attempted_ids: set[uuid.UUID] = set()

        for idx, video in enumerate(targets):
            if idx > 0 and delay > 0:
                await asyncio.sleep(delay)

            attempted_ids.add(video.id)
            processed_count += 1
            try:
                outcome: TranscriptData | Exception = await _fetch_with_backoff(
                    video.youtube_video_id, session
                )
            except Exception as exc:
                outcome = exc

            if isinstance(outcome, TranscriptRateLimitedError):
                rate_limited_triggered = True
                cooldown_until = await _set_global_cooldown(
                    settings.transcript_rate_limit_cooldown_seconds
                )
                course.extraction_cooldown_until = cooldown_until
                await _apply_fetch_outcome(
                    db,
                    video,
                    outcome,
                    had_existing_transcript=video.id in existing_tx_ids,
                    rate_limit_cooldown_until=cooldown_until,
                )
                # Pause immediately: restore unattempted videos to prior/pending status.
                for remaining in targets:
                    if remaining.id not in attempted_ids:
                        if remaining.id in existing_tx_ids:
                            remaining.status = VideoStatus.READY.value
                            remaining.transcript_error = None
                        else:
                            prev_status, prev_err = prior_states.get(
                                remaining.id, (VideoStatus.PENDING.value, None)
                            )
                            remaining.status = prev_status
                            remaining.transcript_error = prev_err
                break

            await _apply_fetch_outcome(
                db,
                video,
                outcome,
                had_existing_transcript=video.id in existing_tx_ids,
            )

        if not rate_limited_triggered and settings.transcript_course_cooldown_seconds > 0:
            course.extraction_cooldown_until = _utcnow() + timedelta(
                seconds=settings.transcript_course_cooldown_seconds
            )

        videos = await course_repo.list_videos_for_course(db, course.id)
        _recompute_course_status(course, videos)
        if rate_limited_triggered:
            course.status_message = (
                "Paused due to YouTube rate limiting. Retry available after cooldown."
            )
        await db.commit()
    except BaseException:
        # Handle interrupted requests / cancellation without leaving videos stuck in processing.
        try:
            await db.rollback()
            refreshed = await course_repo.list_videos_for_course(db, course.id)
            for v in refreshed:
                if v.status == VideoStatus.PROCESSING.value:
                    if v.id in existing_tx_ids:
                        v.status = VideoStatus.READY.value
                        v.transcript_error = None
                    else:
                        prev_status, prev_err = prior_states.get(
                            v.id, (VideoStatus.PENDING.value, None)
                        )
                        v.status = prev_status
                        v.transcript_error = prev_err
            _recompute_course_status(course, refreshed)
            await db.commit()
        except Exception:
            logger.exception("Failed recovering interrupted extraction for course %s", course.id)
        raise
    finally:
        session.close()
        _active_course_jobs.discard(course.id)
        for v in targets:
            _active_video_jobs.discard(v.id)

    video_reads = await build_video_reads(db, course.id, videos)
    return CourseTranscriptResult(
        course_id=course.id,
        course_status=course.status,
        status_message=course.status_message,
        processed_count=processed_count,
        ready_count=sum(1 for v in videos if v.status == VideoStatus.READY.value),
        no_transcript_count=sum(
            1 for v in videos if v.status == VideoStatus.NO_TRANSCRIPT.value
        ),
        rate_limited_count=sum(
            1 for v in videos if v.status == VideoStatus.RATE_LIMITED.value
        ),
        failed_count=sum(1 for v in videos if v.status == VideoStatus.FAILED.value),
        unavailable_count=sum(1 for v in videos if v.status == VideoStatus.UNAVAILABLE.value),
        rate_limited=rate_limited_triggered,
        extraction_cooldown_until=course.extraction_cooldown_until,
        videos=video_reads,
    )


async def retry_video_transcript(
    db: AsyncSession, user: User, course_id: uuid.UUID, video_id: uuid.UUID
) -> VideoTranscriptRetryResponse:
    """Retry transcript extraction for a single eligible video."""
    settings = get_settings()
    course = await _get_owned_course(db, course_id, user.id)
    video = await course_repo.get_video_for_course(db, course_id=course.id, video_id=video_id)
    if video is None:
        raise _video_not_found()

    if video.id in _active_video_jobs or video.status == VideoStatus.PROCESSING.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Transcript extraction is already in progress for this video.",
        )

    existing_tx = await transcript_repo.get_transcript_by_video(db, video.id)
    if video.status == VideoStatus.READY.value and existing_tx is not None:
        video_read = (await build_video_reads(db, course.id, [video]))[0]
        return VideoTranscriptRetryResponse(
            video=video_read,
            transcript=TranscriptRead.model_validate(existing_tx),
            extraction_cooldown_until=course.extraction_cooldown_until,
        )

    if _is_youtube_unavailable(video):
        video.status = VideoStatus.UNAVAILABLE.value
        video.transcript_error = "This video is private, deleted, or unavailable on YouTube."
        video.last_error_code = "unavailable"
        videos = await course_repo.list_videos_for_course(db, course.id)
        _recompute_course_status(course, videos)
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="This video is unavailable on YouTube.",
        )

    if video.status == VideoStatus.NO_TRANSCRIPT.value:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="No captions are available on YouTube for this video.",
        )

    now = _utcnow()
    global_cooldown = await _get_global_cooldown_until()
    can_retry, _, blocked_reason = _evaluate_retry_eligibility(
        video,
        now=now,
        global_cooldown_until=global_cooldown,
        max_retries=settings.transcript_max_retries,
    )
    if not can_retry:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=blocked_reason or "Retry is temporarily unavailable.",
        )

    prior_status = video.status
    prior_error = video.transcript_error
    _active_video_jobs.add(video.id)
    session = requests.Session()
    try:
        video.status = VideoStatus.PROCESSING.value
        video.transcript_error = None
        await db.commit()

        try:
            outcome: TranscriptData | Exception = await _fetch_with_backoff(
                video.youtube_video_id, session
            )
        except Exception as exc:
            outcome = exc

        cooldown_until: datetime | None = None
        if isinstance(outcome, TranscriptRateLimitedError):
            cooldown_until = await _set_global_cooldown(
                settings.transcript_rate_limit_cooldown_seconds
            )
            course.extraction_cooldown_until = cooldown_until

        transcript = await _apply_fetch_outcome(
            db,
            video,
            outcome,
            had_existing_transcript=existing_tx is not None,
            rate_limit_cooldown_until=cooldown_until,
        )
        videos = await course_repo.list_videos_for_course(db, course.id)
        _recompute_course_status(course, videos)
        await db.commit()
    except BaseException:
        try:
            await db.rollback()
            v_refreshed = await course_repo.get_video_for_course(
                db, course_id=course.id, video_id=video.id
            )
            if v_refreshed is not None and v_refreshed.status == VideoStatus.PROCESSING.value:
                v_refreshed.status = (
                    VideoStatus.READY.value if existing_tx is not None else prior_status
                )
                v_refreshed.transcript_error = None if existing_tx is not None else prior_error
                await db.commit()
        except Exception:
            logger.exception("Failed recovering interrupted retry for video %s", video.id)
        raise
    finally:
        session.close()
        _active_video_jobs.discard(video.id)

    video_read = (await build_video_reads(db, course.id, [video]))[0]
    transcript_read = TranscriptRead.model_validate(transcript) if transcript else None
    return VideoTranscriptRetryResponse(
        video=video_read,
        transcript=transcript_read,
        extraction_cooldown_until=course.extraction_cooldown_until,
    )


async def get_video_transcript(
    db: AsyncSession, user: User, course_id: uuid.UUID, video_id: uuid.UUID
) -> Transcript:
    """Return the saved transcript for an owned course's video."""
    course = await _get_owned_course(db, course_id, user.id)
    video = await course_repo.get_video_for_course(db, course_id=course.id, video_id=video_id)
    if video is None:
        raise _video_not_found()

    transcript = await transcript_repo.get_transcript_by_video(db, video.id)
    if transcript is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Transcript has not been extracted for this video yet.",
        )
    return transcript


async def save_manual_transcript(
    db: AsyncSession,
    user: User,
    course_id: uuid.UUID,
    video_id: uuid.UUID,
    data: ManualTranscriptRequest,
) -> VideoTranscriptRetryResponse:
    """Save a user-provided manual transcript when YouTube captions are unavailable."""
    from app.integrations.transcripts import clean_spoken_text, is_usable_transcript_text

    course = await _get_owned_course(db, course_id, user.id)
    video = await course_repo.get_video_for_course(db, course_id=course.id, video_id=video_id)
    if video is None:
        raise _video_not_found()

    cleaned = clean_spoken_text(data.full_text)
    if not is_usable_transcript_text(cleaned):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                "Manual transcript must contain at least 8 meaningful spoken words "
                "and 30 characters."
            ),
        )

    # Split into readable ~25-word segments for search & display.
    words = cleaned.split()
    segments = [
        {
            "text": " ".join(words[i : i + 25]),
            "start": float(idx * 10),
            "duration": 10.0,
        }
        for idx, i in enumerate(range(0, len(words), 25))
    ]
    transcript = await transcript_repo.upsert_transcript(
        db,
        video_id=video.id,
        language=data.language.strip() or "en",
        is_auto_generated=False,
        full_text=cleaned,
        segments=segments,
        word_count=len(words),
    )
    video.status = VideoStatus.READY.value
    video.transcript_error = None
    video.last_error_code = None
    video.debug_error = None
    video.retry_count = 0
    video.next_retry_at = None
    course.last_studied_at = _utcnow()

    videos = await course_repo.list_videos_for_course(db, course.id)
    _recompute_course_status(course, videos)
    await db.commit()

    video_read = (await build_video_reads(db, course.id, [video]))[0]
    return VideoTranscriptRetryResponse(
        video=video_read,
        transcript=TranscriptRead.model_validate(transcript),
        extraction_cooldown_until=course.extraction_cooldown_until,
    )
