# LearnLess AI

**Learn More. Watch Less.**

LearnLess AI turns YouTube playlists into structured courses with extracted transcripts,
AI summaries and notes, flashcards, multiple-choice quizzes, and a course-scoped AI
assistant backed by PostgreSQL.

> **Status: Phases 1–7 Complete.** Authentication, YouTube playlist courses, transcript
> extraction, AI summarization & structured notes, flashcards & quizzes, and the course-scoped
> AI assistant are all integrated end to end.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 15, TypeScript, Tailwind CSS, TanStack Query |
| Backend | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2 (async), Alembic |
| Database | PostgreSQL 16 + pgvector |
| Background jobs | Celery + Redis |
| File storage | MinIO (S3-compatible) |
| Transcript extraction | `youtube-transcript-api` (public caption/timedtext tracks) |
| AI / LLM | OpenAI-compatible Chat Completions API or Google Gemini API (via env vars), with clearly labelled Demo Extractive fallback when no LLM key is set |
| Dev environment | Docker Compose |

```
Browser --> Next.js (3000) --> FastAPI (8001/8000) --+--> PostgreSQL + pgvector
                                                     +--> Redis <--> Celery worker
                                                     +--> YouTube Data API & Captions
                                                     +--> OpenAI / Gemini API (optional)
```

## Quick start

**Prerequisites:** [Docker Desktop](https://www.docker.com/products/docker-desktop/) and Git.

1. **Create `.env` from `.env.example`** (if you don't already have one):
   ```bash
   cp .env.example .env          # Windows PowerShell: copy .env.example .env
   ```
   Fill in:
   - `POSTGRES_PASSWORD`, `JWT_SECRET_KEY`, `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`
   - `YOUTUBE_API_KEY` (required to import YouTube playlists via YouTube Data API v3)
   - **Optional AI key** (Phases 5–7): set either `OPENAI_API_KEY` (or any OpenAI-compatible provider via `OPENAI_BASE_URL` + `OPENAI_MODEL`) **or** `GEMINI_API_KEY` (`GEMINI_MODEL`).
     - If neither LLM key is set, Phases 5–7 automatically run in **Demo Extractive Mode** (clearly labelled in the UI and API responses) using only your course's real extracted transcripts without inventing AI content.

2. **Build and start everything:**
   ```bash
   docker compose up --build
   ```
   The backend container automatically runs `alembic upgrade head` on startup.

3. **Open the application:**
   - Frontend: `http://localhost:3000`
   - Backend API docs (Swagger): `http://localhost:8001/docs` (or `BACKEND_HOST_PORT` in `.env`)
   - Health readiness: `http://localhost:8001/api/v1/health/ready`

## Transcript Extraction Method & Limitations (Phase 4)

- **Method:** `youtube-transcript-api` retrieves publicly available manual or auto-generated YouTube caption tracks (`timedtext`) on demand for user-selected playlist videos.
- **Why not YouTube Data API `captions.download`?** YouTube Data API v3's `captions.download` endpoint requires OAuth 2.0 authorization as the video owner and returns `403 Forbidden` for third-party educational playlists.
- **Limitations & Terms-of-Use Considerations:**
  - Captions are only available if the video is public/unlisted and has manual or auto-generated captions enabled (`no_transcript` is recorded otherwise).
  - YouTube may occasionally rate-limit or temporarily block caption requests from shared/cloud IPs (`failed` status, retryable per video without stopping the rest of the playlist).
  - Transcripts are never fabricated and restricted/private videos or anti-bot checks are never bypassed.

## Running checks & tests

```bash
# Backend unit & integration tests (uses separate learnless_test database)
docker compose exec backend pytest

# Backend lint
docker compose exec backend ruff check .

# Frontend TypeScript check & production build
docker compose exec frontend npm run typecheck
docker compose exec frontend npm run build
```

Stop everything: `docker compose down` (omit `-v` to keep your PostgreSQL data).

## Implemented Phases

1. **Foundation** – Docker Compose, FastAPI, Next.js, PostgreSQL + pgvector, Redis, Alembic.
2. **Authentication** – Register, login, refresh token rotation, logout, JWT protected routes.
3. **Courses & Playlists** – YouTube Data API v3 playlist import, ordered video list, rename/delete, user ownership enforcement.
4. **Video Transcript Extraction** – Sequential playlist extraction with configurable pacing (`TRANSCRIPT_REQUEST_DELAY_SECONDS`), non-speech caption filtering (rejecting `[Music]`/`[Applause]`-only tracks), per-video statuses (`pending`, `processing`, `ready`, `no_transcript`, `rate_limited`, `failed`, `unavailable`), immediate pause + global cooldown on YouTube rate limiting, exponential backoff on transient errors, preservation of existing transcripts, and per-video retry limits.
5. **AI Summarization** – Short & detailed summaries, key points, key concepts, structured Markdown notes, single-video & batch generation, regeneration (`force=true`).
6. **Flashcards & Quizzes** – Grounded Q&A flashcards with reveal-answer and prev/next navigation; 4-option MCQ quizzes with server-side grading, explanations, score percentage, and persisted attempt history.
7. **AI Course Assistant** – Course-scoped Q&A chat retrieving passages from that course's transcripts & summaries, source video citations with timestamps, explicit out-of-scope handling, and persisted chat history.

## More documentation

- [Development guide and troubleshooting](docs/DEVELOPMENT.md)
- [Contributing / Git workflow](CONTRIBUTING.md)
