"""Validate and clean YouTube playlist URLs.

This is a pure function: no network requests, no database, no API quota.
It only looks at the text of the URL.
"""

import re
from dataclasses import dataclass
from urllib.parse import parse_qs, urlparse

# Must match the Course.playlist_id column, String(64).
MAX_PLAYLIST_ID_LENGTH = 64

_YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com"}
_SHORT_HOST = "youtu.be"
_ALLOWED_PATHS = {"/playlist", "/watch"}
_PLAYLIST_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]+$")


class PlaylistURLError(ValueError):
    """Raised when a URL is not a usable YouTube playlist link.

    The message is written for end users. The service layer will turn it
    into an HTTP 422 response.
    """


@dataclass(frozen=True)
class ParsedPlaylist:
    playlist_id: str
    # Cleaned standard URL, always short enough for the 512-char column.
    playlist_url: str


def parse_playlist_url(raw_url: str) -> ParsedPlaylist:
    """Extract the playlist ID from a YouTube link and build a clean URL."""
    url = (raw_url or "").strip()
    if not url:
        raise PlaylistURLError("Please paste a YouTube playlist link.")

    # Allow links pasted without "https://".
    if "://" not in url:
        url = "https://" + url

    try:
        parsed = urlparse(url)
        host = (parsed.hostname or "").lower()
    except ValueError:
        raise PlaylistURLError("That doesn't look like a valid link.") from None

    if parsed.scheme not in ("http", "https"):
        raise PlaylistURLError("That doesn't look like a valid link.")

    if host not in _YOUTUBE_HOSTS and host != _SHORT_HOST:
        raise PlaylistURLError("That is not a YouTube link. Please paste a YouTube playlist link.")

    if host in _YOUTUBE_HOSTS and parsed.path.rstrip("/") not in _ALLOWED_PATHS:
        raise PlaylistURLError("That YouTube link is not a playlist link.")

    list_values = parse_qs(parsed.query).get("list", [])
    playlist_id = list_values[0].strip() if list_values else ""
    if not playlist_id:
        raise PlaylistURLError(
            "This link has no playlist in it. Please paste a playlist link "
            "(it contains 'list=')."
        )

    if len(playlist_id) > MAX_PLAYLIST_ID_LENGTH:
        raise PlaylistURLError("That playlist ID is too long to be valid.")

    if not _PLAYLIST_ID_PATTERN.match(playlist_id):
        raise PlaylistURLError("That playlist ID contains invalid characters.")

    # Auto-generated YouTube Mix playlists start with "RD".
    if playlist_id.startswith("RD"):
        raise PlaylistURLError(
            "YouTube Mix playlists are auto-generated and can't be saved. "
            "Please use a regular playlist."
        )

    return ParsedPlaylist(
        playlist_id=playlist_id,
        playlist_url=f"https://www.youtube.com/playlist?list={playlist_id}",
    )


_VIDEO_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{11}$")


class VideoURLError(ValueError):
    """Raised when a URL is not a usable single YouTube video link."""


@dataclass(frozen=True)
class ParsedVideo:
    video_id: str
    video_url: str


def parse_video_url(raw_url: str) -> ParsedVideo:
    """Extract the 11-character YouTube video ID from watch, youtu.be, shorts, or embed URLs."""
    url = (raw_url or "").strip()
    if not url:
        raise VideoURLError("Please paste a YouTube video link.")

    if "://" not in url:
        url = "https://" + url

    try:
        parsed = urlparse(url)
        host = (parsed.hostname or "").lower()
    except ValueError:
        raise VideoURLError("That doesn't look like a valid link.") from None

    if parsed.scheme not in ("http", "https"):
        raise VideoURLError("That doesn't look like a valid link.")

    if host not in _YOUTUBE_HOSTS and host != _SHORT_HOST:
        raise VideoURLError("That is not a YouTube link. Please paste a YouTube video link.")

    video_id = ""
    path = parsed.path.rstrip("/")
    if host == _SHORT_HOST:
        video_id = path.lstrip("/").split("/")[0] if path else ""
    elif path == "/watch":
        v_vals = parse_qs(parsed.query).get("v", [])
        video_id = v_vals[0].strip() if v_vals else ""
    else:
        for prefix in ("/shorts/", "/embed/", "/live/"):
            if path.startswith(prefix):
                video_id = path[len(prefix) :].split("/")[0]
                break

    if not video_id or not _VIDEO_ID_PATTERN.match(video_id):
        raise VideoURLError(
            "Could not find a valid YouTube video ID in this link. "
            "Try a youtube.com/watch?v=... or youtu.be/... URL."
        )

    return ParsedVideo(
        video_id=video_id,
        video_url=f"https://www.youtube.com/watch?v={video_id}",
    )


def detect_youtube_url_kind(raw_url: str) -> str:
    """Return 'playlist' if the URL explicitly points to a non-Mix playlist, else 'video'."""
    url = (raw_url or "").strip()
    if "://" not in url:
        url = "https://" + url
    try:
        parsed = urlparse(url)
    except ValueError:
        return "video"
    qs = parse_qs(parsed.query)
    list_id = (qs.get("list") or [""])[0].strip()
    if parsed.path.rstrip("/") == "/playlist" or (list_id and not list_id.startswith("RD")):
        return "playlist"
    return "video"