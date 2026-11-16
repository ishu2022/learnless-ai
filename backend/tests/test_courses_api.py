"""Tests for the five /api/v1/courses endpoints (real HTTP, test database, fake YouTube)."""

import uuid

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.core.security import create_access_token
from app.integrations.youtube import (
    PlaylistData,
    PlaylistNotAvailableError,
    PlaylistTooLargeError,
    PlaylistVideo,
    YouTubeUnavailableError,
)
from app.repositories.user_repository import create_user
from app.services import course_service

BASE = "/api/v1/courses"
URL = "https://www.youtube.com/playlist?list=PLabc"


async def make_user(db_engine, email):
    """Create a user in the test database and return auth headers for them."""
    factory = async_sessionmaker(db_engine, expire_on_commit=False)
    async with factory() as session:
        user = await create_user(session, email=email, password_hash="x", full_name="Test User")
        await session.commit()
        return {"Authorization": f"Bearer {create_access_token(user.id)}"}


@pytest.fixture
async def alice(db_engine, db_client):
    return await make_user(db_engine, "alice@example.com")


@pytest.fixture
async def bob(db_engine, db_client):
    return await make_user(db_engine, "bob@example.com")


def playlist(count=3):
    return PlaylistData(
        title="My Course",
        thumbnail_url="https://img.example/pl.jpg",
        videos=[
            PlaylistVideo(
                position=i,
                youtube_video_id=f"vid{i}",
                title=f"Video {i}",
                thumbnail_url=None,
                duration_seconds=60,
            )
            for i in range(count)
        ],
    )


def fake_youtube(monkeypatch, result):
    calls = []

    async def fake_fetch(playlist_id):
        calls.append(playlist_id)
        if isinstance(result, Exception):
            raise result
        return result

    monkeypatch.setattr(course_service, "fetch_playlist", fake_fetch)
    return calls


async def add_course(client, headers, url=URL):
    response = await client.post(BASE, json={"playlist_url": url}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


# ---------- authentication ----------


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("POST", BASE, {"playlist_url": URL}),
        ("GET", BASE, None),
        ("GET", f"{BASE}/{uuid.uuid4()}", None),
        ("PATCH", f"{BASE}/{uuid.uuid4()}", {"title": "New"}),
        ("DELETE", f"{BASE}/{uuid.uuid4()}", None),
    ],
)
async def test_every_endpoint_requires_a_token(db_client, method, path, body):
    response = await db_client.request(method, path, json=body)
    assert response.status_code == 401


async def test_a_bad_token_is_rejected(db_client):
    response = await db_client.get(BASE, headers={"Authorization": "Bearer not-a-real-token"})
    assert response.status_code == 401


# ---------- create ----------


async def test_create_returns_201_with_course_and_videos_in_order(db_client, alice, monkeypatch):
    calls = fake_youtube(monkeypatch, playlist(3))

    response = await db_client.post(BASE, json={"playlist_url": URL}, headers=alice)

    assert response.status_code == 201
    body = response.json()
    assert calls == ["PLabc"]
    assert body["title"] == "My Course"
    assert body["playlist_id"] == "PLabc"
    assert body["playlist_url"] == URL
    assert body["thumbnail_url"] == "https://img.example/pl.jpg"
    assert body["status"] == "pending"
    assert [v["position"] for v in body["videos"]] == [0, 1, 2]
    assert body["videos"][0]["title"] == "Video 0"
    assert body["videos"][0]["duration_seconds"] == 60
    assert "user_id" not in body  # internal ids are not exposed


async def test_duplicate_playlist_gives_409_in_the_standard_error_shape(db_client, alice, monkeypatch):
    fake_youtube(monkeypatch, playlist())
    await add_course(db_client, alice)

    response = await db_client.post(BASE, json={"playlist_url": URL}, headers=alice)

    assert response.status_code == 409
    error = response.json()["error"]
    assert error["code"] == "http_409"
    assert "already saved" in error["message"]


async def test_two_users_can_save_the_same_playlist(db_client, alice, bob, monkeypatch):
    fake_youtube(monkeypatch, playlist())
    await add_course(db_client, alice)
    await add_course(db_client, bob)  # no error


@pytest.mark.parametrize(
    "bad_url",
    [
        "https://example.com/playlist?list=PLabc",
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        "https://www.youtube.com/playlist?list=RDmix",
        "not a link at all",
    ],
)
async def test_invalid_playlist_url_gives_422(db_client, alice, monkeypatch, bad_url):
    calls = fake_youtube(monkeypatch, playlist())
    response = await db_client.post(BASE, json={"playlist_url": bad_url}, headers=alice)
    assert response.status_code == 422
    assert calls == []


async def test_missing_playlist_url_gives_422(db_client, alice):
    response = await db_client.post(BASE, json={}, headers=alice)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


@pytest.mark.parametrize(
    ("error", "expected_status"),
    [
        (PlaylistNotAvailableError("This playlist is private, deleted or does not exist."), 422),
        (PlaylistTooLargeError(300, 200), 422),
        (YouTubeUnavailableError("YouTube is unavailable right now. Please try again later."), 503),
    ],
)
async def test_youtube_problems_map_to_422_or_503_and_save_nothing(
    db_client, alice, monkeypatch, error, expected_status
):
    fake_youtube(monkeypatch, error)

    response = await db_client.post(BASE, json={"playlist_url": URL}, headers=alice)

    assert response.status_code == expected_status
    assert (await db_client.get(BASE, headers=alice)).json() == []


async def test_a_503_does_not_leak_internal_details(db_client, alice, monkeypatch):
    fake_youtube(monkeypatch, YouTubeUnavailableError("YouTube is unavailable right now. Please try again later."))

    response = await db_client.post(BASE, json={"playlist_url": URL}, headers=alice)

    text = response.text.lower()
    assert response.status_code == 503
    assert "key" not in text
    assert "traceback" not in text


# ---------- list and read ----------


async def test_list_is_empty_for_a_new_user(db_client, alice):
    response = await db_client.get(BASE, headers=alice)
    assert response.status_code == 200
    assert response.json() == []


async def test_list_shows_only_own_courses(db_client, alice, bob, monkeypatch):
    fake_youtube(monkeypatch, playlist())
    mine = await add_course(db_client, alice)
    await add_course(db_client, bob)

    response = await db_client.get(BASE, headers=alice)

    assert response.status_code == 200
    assert [c["id"] for c in response.json()] == [mine["id"]]
    assert "videos" not in response.json()[0]  # the list does not carry videos


async def test_read_returns_course_with_ordered_videos(db_client, alice, monkeypatch):
    fake_youtube(monkeypatch, playlist(4))
    created = await add_course(db_client, alice)

    response = await db_client.get(f"{BASE}/{created['id']}", headers=alice)

    assert response.status_code == 200
    body = response.json()
    assert body["id"] == created["id"]
    assert [v["position"] for v in body["videos"]] == [0, 1, 2, 3]


async def test_malformed_course_id_gives_422(db_client, alice):
    response = await db_client.get(f"{BASE}/abc", headers=alice)
    assert response.status_code == 422


# ---------- rename and delete ----------


async def test_rename_changes_the_title(db_client, alice, monkeypatch):
    fake_youtube(monkeypatch, playlist())
    created = await add_course(db_client, alice)

    response = await db_client.patch(
        f"{BASE}/{created['id']}", json={"title": "  Renamed  "}, headers=alice
    )

    assert response.status_code == 200
    assert response.json()["title"] == "Renamed"
    again = await db_client.get(f"{BASE}/{created['id']}", headers=alice)
    assert again.json()["title"] == "Renamed"


@pytest.mark.parametrize("title", ["", "   ", "x" * 256])
async def test_rename_rejects_empty_or_too_long_titles(db_client, alice, monkeypatch, title):
    fake_youtube(monkeypatch, playlist())
    created = await add_course(db_client, alice)

    response = await db_client.patch(f"{BASE}/{created['id']}", json={"title": title}, headers=alice)

    assert response.status_code == 422


async def test_delete_returns_204_then_the_course_is_gone(db_client, alice, monkeypatch):
    fake_youtube(monkeypatch, playlist())
    created = await add_course(db_client, alice)

    response = await db_client.delete(f"{BASE}/{created['id']}", headers=alice)

    assert response.status_code == 204
    assert response.content == b""
    assert (await db_client.get(f"{BASE}/{created['id']}", headers=alice)).status_code == 404
    assert (await db_client.get(BASE, headers=alice)).json() == []


# ---------- ownership ----------


async def test_other_users_course_gives_the_same_404_as_a_missing_one(
    db_client, alice, bob, monkeypatch
):
    fake_youtube(monkeypatch, playlist())
    created = await add_course(db_client, alice)
    course_url = f"{BASE}/{created['id']}"
    missing_url = f"{BASE}/{uuid.uuid4()}"

    attempts = [
        ("GET", course_url, None),
        ("PATCH", course_url, {"title": "Hacked"}),
        ("DELETE", course_url, None),
        ("GET", missing_url, None),
        ("PATCH", missing_url, {"title": "Hacked"}),
        ("DELETE", missing_url, None),
    ]
    for method, url, body in attempts:
        response = await db_client.request(method, url, json=body, headers=bob)
        assert response.status_code == 404, (method, url)
        assert response.json()["error"]["message"] == "Course not found"

    # Alice's course is untouched.
    still_there = await db_client.get(course_url, headers=alice)
    assert still_there.status_code == 200
    assert still_there.json()["title"] == "My Course"