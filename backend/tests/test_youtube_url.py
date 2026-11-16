"""Tests for the YouTube playlist URL validator (pure function, no network)."""

import pytest

from app.utils.youtube_url import (
    MAX_PLAYLIST_ID_LENGTH,
    PlaylistURLError,
    parse_playlist_url,
)


@pytest.mark.parametrize(
    "url",
    [
        "https://www.youtube.com/playlist?list=PLabc123",
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabc123",
        "https://youtu.be/dQw4w9WgXcQ?list=PLabc123",
        "https://m.youtube.com/playlist?list=PLabc123",
        "youtube.com/playlist?list=PLabc123",  # no https://
        "  https://www.youtube.com/playlist?list=PLabc123  ",  # extra spaces
        "https://www.youtube.com/playlist?list=PLabc123&index=3&si=xyz",  # extra params
    ],
)
def test_accepts_valid_playlist_urls(url):
    result = parse_playlist_url(url)
    assert result.playlist_id == "PLabc123"
    assert result.playlist_url == "https://www.youtube.com/playlist?list=PLabc123"


def test_cleaned_url_fits_database_column():
    playlist_id = "PL" + "a" * (MAX_PLAYLIST_ID_LENGTH - 2)  # exactly 64 characters
    result = parse_playlist_url(f"https://www.youtube.com/playlist?list={playlist_id}")
    assert len(result.playlist_id) == 64
    assert len(result.playlist_url) <= 512


@pytest.mark.parametrize(
    ("url", "message"),
    [
        ("", "paste a YouTube playlist link"),
        ("   ", "paste a YouTube playlist link"),
        ("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "no playlist"),
        ("https://youtu.be/dQw4w9WgXcQ", "no playlist"),
        ("https://example.com/playlist?list=PLabc123", "not a YouTube link"),
        ("https://notyoutube.com/playlist?list=PLabc123", "not a YouTube link"),
        ("https://youtube.com.evil.com/playlist?list=PLabc123", "not a YouTube link"),
        ("https://www.youtube.com/channel/abc?list=PLabc123", "not a playlist link"),
        ("https://www.youtube.com/playlist?list=RDdQw4w9WgXcQ", "Mix"),
        ("https://www.youtube.com/playlist?list=PL%24bad", "invalid characters"),
        ("ftp://youtube.com/playlist?list=PLabc123", "valid link"),
    ],
)
def test_rejects_invalid_urls_with_clear_message(url, message):
    with pytest.raises(PlaylistURLError, match=message):
        parse_playlist_url(url)


def test_rejects_playlist_id_over_64_characters():
    too_long = "PL" + "a" * (MAX_PLAYLIST_ID_LENGTH - 1)  # 65 characters
    with pytest.raises(PlaylistURLError, match="too long"):
        parse_playlist_url(f"https://www.youtube.com/playlist?list={too_long}")