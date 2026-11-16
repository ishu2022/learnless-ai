"""Tests for the YouTube client using fake responses (no internet, no quota)."""

import asyncio
import logging
from types import SimpleNamespace

import httpx
import pytest

from app.integrations import youtube
from app.integrations.youtube import (
    PlaylistNotAvailableError,
    PlaylistTooLargeError,
    YouTubeUnavailableError,
    parse_duration,
)


@pytest.fixture(autouse=True)
def fake_key(monkeypatch):
    monkeypatch.setattr(youtube, "get_settings", lambda: SimpleNamespace(youtube_api_key="test-key"))


def thumbs(name):
    return {"medium": {"url": f"https://img.example/{name}.jpg"}}


def api_error(status, reason):
    return httpx.Response(status, json={"error": {"code": status, "errors": [{"reason": reason}]}})


def item(video_id, title="Video"):
    return {
        "snippet": {
            "title": title,
            "thumbnails": thumbs(video_id),
            "resourceId": {"videoId": video_id},
        },
        "contentDetails": {"videoId": video_id},
    }


PLAYLIST = {"items": [{"snippet": {"title": "My Course", "thumbnails": thumbs("pl")}}]}


def fetch(routes, calls=None, **kwargs):
    """Run fetch_playlist against fake routes: {'playlists': ..., 'playlistItems': ..., 'videos': ...}.

    A route value is a JSON dict, an httpx.Response, or a function(request) returning either.
    """
    calls = calls if calls is not None else []

    def handler(request):
        name = request.url.path.rsplit("/", 1)[-1]
        calls.append(name)
        route = routes[name]
        if callable(route):
            route = route(request)
        return route if isinstance(route, httpx.Response) else httpx.Response(200, json=route)

    async def go():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await youtube.fetch_playlist("PLabc", client=client, **kwargs)

    return asyncio.run(go())


@pytest.mark.parametrize(
    ("iso", "seconds"),
    [("PT1H2M3S", 3723), ("PT45S", 45), ("PT10M", 600), ("PT2H", 7200), ("P1DT1H", 90000),
     ("P0D", 0), (None, None), ("garbage", None)],
)
def test_parse_duration(iso, seconds):
    assert parse_duration(iso) == seconds


def test_fetches_playlist_with_videos_in_order():
    unavailable = {"snippet": {"resourceId": {"videoId": "v3"}}, "contentDetails": {"videoId": "v3"}}
    routes = {
        "playlists": PLAYLIST,
        "playlistItems": {
            "items": [item("v1", "Intro"), item("v2", "Part 2"), unavailable],
            "pageInfo": {"totalResults": 3},
        },
        "videos": {
            "items": [
                {"id": "v1", "contentDetails": {"duration": "PT10M"}},
                {"id": "v2", "contentDetails": {"duration": "PT1H2M3S"}},
            ]
        },
    }
    data = fetch(routes)

    assert data.title == "My Course"
    assert data.thumbnail_url == "https://img.example/pl.jpg"
    assert [v.youtube_video_id for v in data.videos] == ["v1", "v2", "v3"]
    assert [v.position for v in data.videos] == [0, 1, 2]
    assert data.videos[0].title == "Intro"
    assert data.videos[0].duration_seconds == 600
    assert data.videos[1].duration_seconds == 3723
    # The unavailable entry keeps its place, with a placeholder title and no metadata.
    assert data.videos[2].title == youtube.UNAVAILABLE_TITLE
    assert data.videos[2].thumbnail_url is None
    assert data.videos[2].duration_seconds is None


def test_follows_pagination_in_order():
    def items_page(request):
        if request.url.params.get("pageToken") is None:
            return {"items": [item("v1"), item("v2")], "nextPageToken": "T2", "pageInfo": {"totalResults": 3}}
        return {"items": [item("v3")], "pageInfo": {"totalResults": 3}}

    routes = {"playlists": PLAYLIST, "playlistItems": items_page, "videos": {"items": []}}
    data = fetch(routes)
    assert [v.youtube_video_id for v in data.videos] == ["v1", "v2", "v3"]
    assert [v.position for v in data.videos] == [0, 1, 2]


def test_sends_api_key_and_requested_playlist():
    seen = []

    def playlists(request):
        seen.append(dict(request.url.params))
        return PLAYLIST

    routes = {
        "playlists": playlists,
        "playlistItems": {"items": [], "pageInfo": {"totalResults": 0}},
        "videos": {"items": []},
    }
    fetch(routes)
    assert seen[0]["key"] == "test-key"
    assert seen[0]["id"] == "PLabc"


def test_durations_are_requested_in_batches_of_50():
    calls = []
    routes = {
        "playlists": PLAYLIST,
        "playlistItems": {"items": [item(f"v{i}") for i in range(120)], "pageInfo": {"totalResults": 120}},
        "videos": {"items": []},
    }
    data = fetch(routes, calls)
    assert len(data.videos) == 120
    assert calls.count("videos") == 3  # 50 + 50 + 20


def test_empty_playlist_lookup_means_not_available():
    with pytest.raises(PlaylistNotAvailableError):
        fetch({"playlists": {"items": []}})


def test_playlist_not_found_error_means_not_available():
    routes = {"playlists": PLAYLIST, "playlistItems": api_error(404, "playlistNotFound")}
    with pytest.raises(PlaylistNotAvailableError):
        fetch(routes)


def test_forbidden_playlist_means_not_available():
    with pytest.raises(PlaylistNotAvailableError):
        fetch({"playlists": api_error(403, "playlistForbidden")})


def test_too_many_videos_is_rejected_before_fetching_the_rest():
    calls = []
    routes = {
        "playlists": PLAYLIST,
        "playlistItems": {"items": [], "pageInfo": {"totalResults": 201}},
        "videos": {"items": []},
    }
    with pytest.raises(PlaylistTooLargeError) as excinfo:
        fetch(routes, calls)
    assert excinfo.value.total == 201
    assert excinfo.value.maximum == 200
    assert "videos" not in calls


def test_quota_exceeded_is_service_unavailable():
    with pytest.raises(YouTubeUnavailableError):
        fetch({"playlists": api_error(403, "quotaExceeded")})


def test_invalid_api_key_is_service_unavailable_and_logged(caplog):
    with caplog.at_level(logging.ERROR):
        with pytest.raises(YouTubeUnavailableError):
            fetch({"playlists": api_error(400, "keyInvalid")})
    assert "keyInvalid" in caplog.text  # useful for us in the logs
    assert "test-key" not in caplog.text  # but never the key itself


def test_youtube_outage_is_service_unavailable():
    with pytest.raises(YouTubeUnavailableError):
                fetch({"playlists": api_error(503, "backendError")})

def test_network_timeout_is_service_unavailable(caplog):
    def timeout(request):
        raise httpx.ReadTimeout("timed out", request=request)

    with caplog.at_level(logging.WARNING), pytest.raises(YouTubeUnavailableError):
        fetch({"playlists": timeout})
    assert "test-key" not in caplog.text  # the key must never reach the logs


def test_invalid_json_response_is_service_unavailable():
    broken = httpx.Response(200, content=b"<html>this is not json</html>")
    with pytest.raises(YouTubeUnavailableError):
        fetch({"playlists": broken})


def test_missing_api_key_is_service_unavailable_without_calling_youtube(monkeypatch):
    monkeypatch.setattr(youtube, "get_settings", lambda: SimpleNamespace(youtube_api_key=""))
    calls = []
    with pytest.raises(YouTubeUnavailableError):
        fetch({"playlists": PLAYLIST}, calls=calls)
    assert calls == []  # no request was made at all