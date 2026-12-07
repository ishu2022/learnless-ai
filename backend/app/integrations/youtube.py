"""Read-only YouTube Data API client (API key, no user login).

Raises its own small exceptions and never imports FastAPI, so it is easy to
test with fake responses. The service layer turns these into HTTP errors:
  PlaylistNotAvailableError -> 422
  PlaylistTooLargeError     -> 422
  YouTubeUnavailableError   -> 503
"""

import logging
import re
from dataclasses import dataclass

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)

API_BASE = "https://www.googleapis.com/youtube/v3"
MAX_VIDEOS = 200
PAGE_SIZE = 50  # the API allows at most 50 items per request
TIMEOUT = httpx.Timeout(10.0)
UNAVAILABLE_TITLE = "Unavailable video"

# Error reasons from the API that mean "the playlist itself can't be used".
_PLAYLIST_REASONS = {"playlistNotFound", "playlistForbidden", "playlistItemsNotAccessible"}
# Error reasons that mean "our quota or key has a problem" (not the user's fault).
_QUOTA_REASONS = {"quotaExceeded", "dailyLimitExceeded", "rateLimitExceeded", "userRateLimitExceeded"}

_DURATION = re.compile(r"^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$")


class YouTubeError(Exception):
    """Base class for YouTube client errors."""


class PlaylistNotAvailableError(YouTubeError):
    """Playlist is private, deleted or does not exist."""


class VideoNotAvailableError(YouTubeError):
    """Single video is private, deleted or does not exist."""


class PlaylistTooLargeError(YouTubeError):
    def __init__(self, total: int, maximum: int):
        super().__init__(f"Playlist has {total} videos; the limit is {maximum}.")
        self.total = total
        self.maximum = maximum


class YouTubeUnavailableError(YouTubeError):
    """YouTube is down, our quota is used up, or our API key is not working."""


@dataclass(frozen=True)
class PlaylistVideo:
    position: int  # 0-based position in the playlist
    youtube_video_id: str
    title: str
    thumbnail_url: str | None
    duration_seconds: int | None


@dataclass(frozen=True)
class PlaylistData:
    title: str
    thumbnail_url: str | None
    videos: list[PlaylistVideo]


def parse_duration(iso: str | None) -> int | None:
    """Turn an ISO 8601 duration like 'PT1H2M3S' into seconds."""
    match = _DURATION.match(iso or "")
    if not match:
        return None
    days, hours, minutes, seconds = (int(g or 0) for g in match.groups())
    return days * 86400 + hours * 3600 + minutes * 60 + seconds


def _pick_thumbnail(thumbnails: dict | None) -> str | None:
    for size in ("medium", "high", "default", "standard", "maxres"):
        url = ((thumbnails or {}).get(size) or {}).get("url")
        if url:
            return url[:1024]
    return None


def _raise_for_error(path: str, response: httpx.Response) -> None:
    reason = ""
    try:
        errors = response.json().get("error", {}).get("errors", [])
        reason = (errors[0].get("reason") or "") if errors else ""
    except (ValueError, AttributeError, IndexError):
        pass

    if reason in _PLAYLIST_REASONS:
        raise PlaylistNotAvailableError("This playlist is private, deleted or does not exist.")
    if reason in _QUOTA_REASONS:
        logger.warning("YouTube quota problem on %s (reason=%s)", path, reason)
        raise YouTubeUnavailableError("YouTube is busy right now. Please try again later.")

    # Anything else (bad key, API not enabled, YouTube outage, ...) is our side or
    # YouTube's, not the user's. Log the details for us, keep the message generic.
    logger.error("YouTube API error on %s: status=%s reason=%s", path, response.status_code, reason)
    raise YouTubeUnavailableError("YouTube is unavailable right now. Please try again later.")


async def _get(client: httpx.AsyncClient, path: str, params: dict, api_key: str) -> dict:
    try:
        response = await client.get(f"{API_BASE}/{path}", params={**params, "key": api_key})
    except httpx.HTTPError as exc:
        # Log only the error type: httpx messages can contain the full URL, including the key.
        logger.warning("YouTube request to %s failed: %s", path, type(exc).__name__)
        raise YouTubeUnavailableError("YouTube is unavailable right now. Please try again later.") from None

    if response.status_code != 200:
        _raise_for_error(path, response)

    try:
        return response.json()
    except ValueError:
        logger.error("YouTube returned invalid JSON on %s", path)
        raise YouTubeUnavailableError("YouTube is unavailable right now. Please try again later.") from None


async def _fetch(client: httpx.AsyncClient, playlist_id: str, api_key: str, max_videos: int) -> PlaylistData:
    # 1. Playlist title and thumbnail.
    data = await _get(client, "playlists", {"part": "snippet", "id": playlist_id}, api_key)
    found = data.get("items") or []
    if not found:
        raise PlaylistNotAvailableError("This playlist is private, deleted or does not exist.")
    snippet = found[0].get("snippet") or {}
    title = (snippet.get("title") or "Untitled playlist")[:255]
    thumbnail_url = _pick_thumbnail(snippet.get("thumbnails"))

    # 2. Playlist entries, one page at a time. Stop early if it is too big.
    entries: list[dict] = []
    page_token = None
    while True:
        params = {"part": "snippet,contentDetails", "playlistId": playlist_id, "maxResults": PAGE_SIZE}
        if page_token:
            params["pageToken"] = page_token
        page = await _get(client, "playlistItems", params, api_key)
        total = (page.get("pageInfo") or {}).get("totalResults") or 0
        if total > max_videos:
            raise PlaylistTooLargeError(total, max_videos)
        entries.extend(page.get("items") or [])
        if len(entries) > max_videos:
            raise PlaylistTooLargeError(len(entries), max_videos)
        page_token = page.get("nextPageToken")
        if not page_token:
            break

    # 3. Work out each entry's video id (position comes from the list order).
    ordered: list[tuple[int, str, dict]] = []
    for position, item in enumerate(entries):
        item_snippet = item.get("snippet") or {}
        video_id = (item.get("contentDetails") or {}).get("videoId") or (
            item_snippet.get("resourceId") or {}
        ).get("videoId")
        if not video_id:
            logger.warning("Skipping playlist entry %s with no video id", position)
            continue
        ordered.append((position, video_id, item_snippet))

    # 4. Durations, up to 50 videos per request. Missing videos simply get no duration.
    durations: dict[str, int | None] = {}
    video_ids = [video_id for _, video_id, _ in ordered]
    for start in range(0, len(video_ids), PAGE_SIZE):
        batch = video_ids[start : start + PAGE_SIZE]
        result = await _get(client, "videos", {"part": "contentDetails", "id": ",".join(batch)}, api_key)
        for video in result.get("items") or []:
            durations[video.get("id")] = parse_duration((video.get("contentDetails") or {}).get("duration"))

    videos = [
        PlaylistVideo(
            position=position,
            youtube_video_id=video_id,
            title=(item_snippet.get("title") or UNAVAILABLE_TITLE)[:255],
            thumbnail_url=_pick_thumbnail(item_snippet.get("thumbnails")),
            duration_seconds=durations.get(video_id),
        )
        for position, video_id, item_snippet in ordered
    ]
    return PlaylistData(title=title, thumbnail_url=thumbnail_url, videos=videos)


async def fetch_playlist(
    playlist_id: str,
    *,
    max_videos: int = MAX_VIDEOS,
    client: httpx.AsyncClient | None = None,
) -> PlaylistData:
    """Fetch a playlist's details and videos. Pass `client` in tests to use fake responses."""
    api_key = get_settings().youtube_api_key
    if not api_key:
        logger.error("YOUTUBE_API_KEY is not set; cannot fetch playlists")
        raise YouTubeUnavailableError("YouTube is unavailable right now. Please try again later.")

    if client is not None:
        return await _fetch(client, playlist_id, api_key, max_videos)
    async with httpx.AsyncClient(timeout=TIMEOUT) as own_client:
        return await _fetch(own_client, playlist_id, api_key, max_videos)


async def _fetch_video(
    client: httpx.AsyncClient, video_id: str, api_key: str
) -> PlaylistVideo:
    data = await _get(
        client, "videos", {"part": "snippet,contentDetails", "id": video_id}, api_key
    )
    items = data.get("items") or []
    if not items:
        raise VideoNotAvailableError("This video is private, deleted, or does not exist.")
    item = items[0]
    snippet = item.get("snippet") or {}
    content = item.get("contentDetails") or {}
    return PlaylistVideo(
        position=0,
        youtube_video_id=video_id,
        title=(snippet.get("title") or "Untitled video")[:255],
        thumbnail_url=_pick_thumbnail(snippet.get("thumbnails")),
        duration_seconds=parse_duration(content.get("duration")),
    )


async def fetch_single_video(
    video_id: str,
    *,
    client: httpx.AsyncClient | None = None,
) -> PlaylistVideo:
    """Fetch a single YouTube video's title, thumbnail, and duration."""
    api_key = get_settings().youtube_api_key
    if not api_key:
        logger.error("YOUTUBE_API_KEY is not set; cannot fetch video metadata")
        raise YouTubeUnavailableError("YouTube is unavailable right now. Please try again later.")

    if client is not None:
        return await _fetch_video(client, video_id, api_key)
    async with httpx.AsyncClient(timeout=TIMEOUT) as own_client:
        return await _fetch_video(own_client, video_id, api_key)