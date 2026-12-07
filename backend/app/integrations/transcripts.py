"""YouTube caption/transcript extraction using youtube-transcript-api.

Uses YouTube's public timedtext/caption interface (manual or auto-generated
captions that the uploader/YouTube makes publicly available). It never invents
transcripts, never uses proxies/IP rotation, and never bypasses private videos,
paywalls, or anti-bot restrictions.
"""

import asyncio
import logging
import re
from dataclasses import dataclass

import requests
from youtube_transcript_api import YouTubeTranscriptApi
from youtube_transcript_api._errors import (
    AgeRestricted,
    CookieError,
    CouldNotRetrieveTranscript,
    FailedToCreateConsentCookie,
    HTTPError,
    InvalidVideoId,
    IpBlocked,
    NoTranscriptFound,
    PoTokenRequired,
    RequestBlocked,
    TranscriptsDisabled,
    VideoUnavailable,
    VideoUnplayable,
    YouTubeDataUnparsable,
    YouTubeRequestFailed,
)

from app.core.config import get_settings

logger = logging.getLogger(__name__)

_WHITESPACE_RE = re.compile(r"\s+")
# Strip non-speech audio cues like [Music], [Applause], (Laughter), ♪, etc.
_NON_SPEECH_RE = re.compile(
    r"(\[[^\]]{1,40}\]|\((?:music|applause|laughter|cheering|sound|inaudible|sfx)[^)]*\)|[♪♫]+)",
    re.IGNORECASE,
)
_PREFERRED_LANGUAGES = ("en", "en-US", "en-GB")
_MIN_SPOKEN_WORDS = 8
_MIN_SPOKEN_CHARS = 30


class TranscriptError(Exception):
    """Base error for transcript extraction."""

    def __init__(self, message: str, *, debug_detail: str | None = None):
        super().__init__(message)
        self.debug_detail = debug_detail or message


class TranscriptNotAvailableError(TranscriptError):
    """Captions are genuinely disabled, missing, or contain no spoken text."""


class TranscriptVideoUnavailableError(TranscriptError):
    """The YouTube video itself is private, deleted, age-restricted, or invalid."""


class TranscriptRateLimitedError(TranscriptError):
    """YouTube temporarily blocked or rate-limited caption requests."""


class TranscriptFetchError(TranscriptError):
    """Transient network, parsing, or non-429 YouTube request error (retryable)."""


@dataclass(frozen=True)
class TranscriptSegmentData:
    text: str
    start: float
    duration: float


@dataclass(frozen=True)
class TranscriptData:
    language: str | None
    is_auto_generated: bool
    full_text: str
    segments: list[TranscriptSegmentData]
    word_count: int


def _clean_text(text: str) -> str:
    return _WHITESPACE_RE.sub(" ", text).strip()


def clean_spoken_text(text: str) -> str:
    """Remove non-speech cues like [Music] or [Applause] and normalize whitespace."""
    without_cues = _NON_SPEECH_RE.sub(" ", text)
    return _clean_text(without_cues)


def is_usable_transcript_text(text: str) -> bool:
    """Return True only if text has meaningful spoken content beyond audio cues."""
    spoken = clean_spoken_text(text)
    return len(spoken) >= _MIN_SPOKEN_CHARS and len(spoken.split()) >= _MIN_SPOKEN_WORDS


def _sanitize_debug(exc: Exception) -> str:
    raw = f"{type(exc).__name__}: {str(exc)[:300]}"
    # Strip any URLs or query strings so tokens/cookies are never stored.
    return re.sub(r"https?://\S+", "[url]", raw)


def _is_rate_limit_exception(exc: Exception) -> bool:
    if isinstance(exc, (IpBlocked, RequestBlocked, PoTokenRequired)):
        return True
    msg = str(exc).lower()
    return "429" in msg or "too many requests" in msg or "ipblocked" in msg or "bot" in msg


def _select_transcript(transcript_list):
    """Pick the best available transcript: English manual > English auto > any manual > any auto."""
    try:
        return transcript_list.find_manually_created_transcript(_PREFERRED_LANGUAGES)
    except NoTranscriptFound:
        pass

    try:
        return transcript_list.find_generated_transcript(_PREFERRED_LANGUAGES)
    except NoTranscriptFound:
        pass

    available = list(transcript_list)
    manual = [t for t in available if not getattr(t, "is_generated", False)]
    if manual:
        return manual[0]
    if available:
        return available[0]
    raise NoTranscriptFound("", list(_PREFERRED_LANGUAGES), transcript_list)


def _fetch_sync(
    youtube_video_id: str, http_client: requests.Session | None = None
) -> TranscriptData:
    api = YouTubeTranscriptApi(http_client=http_client)
    try:
        transcript_list = api.list(youtube_video_id)
        chosen = _select_transcript(transcript_list)
        fetched = chosen.fetch()
    except (TranscriptsDisabled, NoTranscriptFound) as exc:
        raise TranscriptNotAvailableError(
            "No captions available for this video.",
            debug_detail=_sanitize_debug(exc),
        ) from None
    except (VideoUnavailable, VideoUnplayable, InvalidVideoId, AgeRestricted) as exc:
        raise TranscriptVideoUnavailableError(
            "This video is unavailable or restricted on YouTube.",
            debug_detail=_sanitize_debug(exc),
        ) from None
    except (IpBlocked, RequestBlocked, PoTokenRequired) as exc:
        logger.warning(
            "YouTube caption rate limit for %s (%s)", youtube_video_id, type(exc).__name__
        )
        raise TranscriptRateLimitedError(
            "YouTube is temporarily limiting caption requests. Please wait before trying again.",
            debug_detail=_sanitize_debug(exc),
        ) from None
    except (
        YouTubeRequestFailed,
        HTTPError,
        YouTubeDataUnparsable,
        CouldNotRetrieveTranscript,
        FailedToCreateConsentCookie,
        CookieError,
        requests.exceptions.RequestException,
    ) as exc:
        if _is_rate_limit_exception(exc):
            logger.warning(
                "YouTube HTTP rate limit for %s (%s)", youtube_video_id, type(exc).__name__
            )
            raise TranscriptRateLimitedError(
                "YouTube is temporarily limiting caption requests. "
                "Please wait before trying again.",
                debug_detail=_sanitize_debug(exc),
            ) from None
        logger.warning("Transcript fetch failed for %s: %s", youtube_video_id, type(exc).__name__)
        raise TranscriptFetchError(
            "Transcript extraction failed due to a temporary connection or YouTube error.",
            debug_detail=_sanitize_debug(exc),
        ) from None
    except Exception as exc:
        logger.warning(
            "Unexpected error fetching transcript for %s: %s",
            youtube_video_id,
            type(exc).__name__,
        )
        raise TranscriptFetchError(
            "Unexpected error while retrieving captions.",
            debug_detail=_sanitize_debug(exc),
        ) from None

    segments: list[TranscriptSegmentData] = []
    spoken_parts: list[str] = []
    for item in fetched:
        raw_text = item.text if hasattr(item, "text") else item.get("text", "")
        cleaned_seg = clean_spoken_text(str(raw_text))
        if not cleaned_seg:
            continue
        start = float(item.start if hasattr(item, "start") else item.get("start", 0.0))
        duration = float(item.duration if hasattr(item, "duration") else item.get("duration", 0.0))
        segments.append(TranscriptSegmentData(text=cleaned_seg, start=start, duration=duration))
        spoken_parts.append(cleaned_seg)

    full_text = " ".join(spoken_parts).strip()
    if not full_text or not is_usable_transcript_text(full_text):
        raise TranscriptNotAvailableError(
            "Captions contain only non-speech cues (e.g. [Music]/[Applause]) or no spoken content.",
            debug_detail="Captions contained fewer than minimum spoken words after filtering cues",
        )

    word_count = len(full_text.split())
    language = getattr(fetched, "language_code", None) or getattr(chosen, "language_code", None)
    is_generated = bool(
        getattr(fetched, "is_generated", getattr(chosen, "is_generated", False))
    )
    return TranscriptData(
        language=language,
        is_auto_generated=is_generated,
        full_text=full_text,
        segments=segments,
        word_count=word_count,
    )


async def fetch_transcript(
    youtube_video_id: str, *, http_client: requests.Session | None = None
) -> TranscriptData:
    """Fetch a YouTube video's captions without blocking the async event loop."""
    return await asyncio.to_thread(_fetch_sync, youtube_video_id, http_client)


async def fetch_transcript_with_backoff(
    youtube_video_id: str, *, http_client: requests.Session | None = None
) -> TranscriptData:
    """Fetch transcript with exponential backoff ONLY for transient fetch errors.

    Never retries TranscriptNotAvailableError, TranscriptVideoUnavailableError,
    or TranscriptRateLimitedError automatically.
    """
    settings = get_settings()
    max_retries = max(0, settings.transcript_transient_retries)
    base_delay = max(0.0, settings.transcript_backoff_base_seconds)
    max_delay = max(base_delay, settings.transcript_backoff_max_seconds)

    attempt = 0
    while True:
        try:
            return await fetch_transcript(youtube_video_id, http_client=http_client)
        except (
            TranscriptNotAvailableError,
            TranscriptVideoUnavailableError,
            TranscriptRateLimitedError,
        ):
            raise
        except TranscriptFetchError:
            if attempt >= max_retries:
                raise
            delay = min(max_delay, base_delay * (2**attempt)) if base_delay > 0 else 0.0
            attempt += 1
            if delay > 0:
                await asyncio.sleep(delay)
