# LearnLess AI — Phases 7–10 Audit

**Repository Branch:** `feature/phases-7-10-redesign`  
**Date:** 2026-12-07  
**Alembic Head:** `ce15b2fb2e9e`

## 1. Root Causes Found & Fixed

1. **Single-Video Import `405 Method Not Allowed` & Dashboard `Total Courses = 0` Mismatch**
   - **Cause:** `learnless-ai-backend-1` was running an older uvicorn worker loaded prior to adding `/api/v1/courses/import-video`, `/api/v1/courses/preview-youtube`, `/api/v1/analytics/overview`, `/api/v1/notes`, and progress routes. `POST /api/v1/courses/import-video` matched `/{course_id}` (`GET, PATCH, DELETE`) returning HTTP 405, while `GET /api/v1/analytics/overview` returned HTTP 404 leaving `analytics?.total_courses ?? 0` at `0` while `/api/v1/courses` returned active courses.
   - **Fix:** Restarted `backend` to load updated routes, added error banners on `/dashboard` so API failures never silently render `0`, and used `courses.length` fallback for course totals while analytics loads.

2. **Notes Create & Delete Coverage**
   - **Cause:** `PATCH /courses/{course_id}/videos/{video_id}/summary` previously returned HTTP 404 when no AI summary existed yet, and no delete endpoint existed for saved notes/summaries.
   - **Fix:** Updated `summary_service.update_video_summary` to allow creating a manual note (`generation_mode="manual"`) on any owned video, added `DELETE /courses/{course_id}/videos/{video_id}/summary` (`204 No Content`), and connected confirmation dialogs in `/notes` and course/video Notes tabs.

3. **Course Rename Response Stats**
   - **Cause:** `PATCH /courses/{course_id}` returned `CourseRead.model_validate(course)` with default `0` stats.
   - **Fix:** Updated `rename_course` endpoint to attach `get_course_stats_map` counts via `course_service.course_to_read`.

4. **AI Provider Runtime Configuration (`gemini-2.0-flash` 404 & Container Env Refresh)**
   - **Cause:** `learnless-ai-backend-1` held pre-update container env vars from creation time, and Google Gemini `v1beta` returned HTTP `404` on retired `gemini-2.0-flash` and `404`/`503` on several legacy/aliased IDs while `gemini-3.5-flash` and `gemini-3-flash-preview` returned HTTP `200`.
   - **Fix:** Recreated `backend` cleanly via `docker compose up -d --no-deps backend`, updated default `gemini_model` in `backend/app/core/config.py` and `.env.example` to `gemini-3.5-flash`, and added automatic `404`/`503` model fallback in `backend/app/integrations/llm.py`. Verified genuine `generation_mode="ai"` (`model_name="gemini-3.5-flash"`) live across summaries, flashcards, quizzes, and grounded AI chat.

5. **Missing Sidebar Pages (Previous HTTP 404s)**
   - **Cause:** Frontend logs showed 404s on `/courses`, `/notes`, `/transcripts`, `/flashcards`, `/quizzes`, `/chat`, `/analytics`, `/settings`, and single-video workspace `/courses/[id]/videos/[videoId]`.
   - **Fix:** Implemented all 14 Next.js App Router pages backed by real FastAPI endpoints.

## 2. Scope Boundaries & Honest Limitations

- **Direct Local Video File Upload:** Not implemented because the repository has no media transcription pipeline (e.g., Whisper/ffmpeg). Manual transcript entry (`PUT /api/v1/courses/{course_id}/videos/{video_id}/transcript`) is supported instead.
- **MinIO (`storage`):** Readiness check `/api/v1/health/ready` reports `storage: error (TimeoutError)` when the optional MinIO container is not started; PostgreSQL (`pgvector 0.8.7`) and Redis are healthy.
- **AI Provider Fallback:** When an LLM key is unset (`LLM_PROVIDER=none` or empty key), services transparently fall back to deterministic `generation_mode="demo"`. With active credentials in runtime, `gemini-3.5-flash` (`generation_mode="ai"`) was verified live.
