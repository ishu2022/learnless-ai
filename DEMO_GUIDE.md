# LearnLess AI — Demo Guide & Run Commands

## 1. Prerequisites & Running the Stack (CMD / PowerShell)

Open a terminal in `C:\Users\ishik\OneDrive\Desktop\GroupProject\FYP\learnless-ai`:

```cmd
docker compose up -d postgres redis backend frontend
docker compose ps
```

> **Tip:** Whenever `.env` values are updated (for example AI keys), run `docker compose up -d --no-deps backend` rather than `docker compose restart backend` so Docker Compose passes the refreshed environment variables to the container.

- Frontend URL: `http://localhost:3000`
- Backend API / Swagger Docs: `http://localhost:8000/docs`

## 2. Step-by-Step Demo Flow

1. **Landing & Authentication (`/` -> `/register` or `/login`)**
   - Open `http://localhost:3000` to view LearnLess AI's overview, features, dark/light theme toggle, and live service status.
   - Sign in (or register a new account).

2. **Workflow A — Standalone Single YouTube Video (`/dashboard` -> `/courses/[id]/videos/[videoId]`)**
   - On `/dashboard`, select **Single Video** inside *Import YouTube Video or Playlist*.
   - Paste any standalone YouTube lecture link (for example `https://www.youtube.com/watch?v=kqtD5dpn9C8`), optionally click **Preview**, then click **Import Video**.
   - In the dedicated Video Workspace:
     - Play the embedded YouTube video and click timestamps to jump directly to key moments.
     - Open **Transcript** -> click **Extract** (or enter custom captions via **Manual Transcript** if YouTube rate-limits your IP).
     - Open **Summary** / **Study Notes** -> generate the Gemini AI summary (`gemini-3.5-flash`), edit Markdown notes inline, Copy, or Export `.md`.
     - Open **Flashcards** -> flip cards and mark **Know** or **Needs Revision**.
     - Open **Quizzes** -> generate MCQs, submit answers, and inspect explanations.
     - Open **Ask AI** -> ask a question (including English questions over Hindi/Hinglish lectures) and click timestamp citations.
     - Click **Mark Completed** in the top bar.

3. **Workflow B — Playlist Course (`/dashboard` -> `/courses` -> `/courses/[id]`)**
   - Switch the import card to **Playlist Course**, paste a playlist URL (for example `https://www.youtube.com/playlist?list=PLZHQObOWTQDNU6R1_67000Dx_ZCJB-3pi`), click **Preview** to confirm video count, then **Import Playlist**.
   - Browse `/courses` (Grid/List toggle, Search, Sort, Rename, Delete with confirmation).
   - Open any video inside the playlist to view its dedicated workspace and generate individual video summaries (`POST /courses/{course_id}/videos/{video_id}/summary`), or open the existing **Microprocessor** course to showcase all 17 lectures, 17 preserved transcripts, and saved summaries.

4. **Hub Pages, Analytics & Settings**
   - `/notes`: Search, create manual notes for any video, edit Markdown, export `.md`, or delete with confirmation.
   - `/transcripts`, `/flashcards`, `/quizzes`, `/chat`: Course selector hubs accessible directly from the sidebar.
   - `/analytics`: Real PostgreSQL-backed course progress bars, quiz averages, flashcard mastery counts, streak, and documented 200 WPM time-saved metrics.
   - `/settings`: Update display name, switch `Light` / `Dark` / `System` theme, change password, or sign out.
