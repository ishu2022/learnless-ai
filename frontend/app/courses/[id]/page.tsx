"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";

import { AskAiTab } from "@/components/course/ask-ai-tab";
import { FlashcardsTab } from "@/components/course/flashcards-tab";
import { QuizzesTab } from "@/components/course/quizzes-tab";
import { SummariesTab } from "@/components/course/summaries-tab";
import { TranscriptsTab } from "@/components/course/transcripts-tab";
import { RequireAuth } from "@/components/require-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useCourse, useDeleteCourse, useRenameCourse } from "@/hooks/use-courses";
import { ApiError } from "@/lib/api";
import { fieldErrorsFrom } from "@/lib/form-errors";
import type { CourseDetail, Video } from "@/types/course";

type CourseTab = "videos" | "transcripts" | "summaries" | "flashcards" | "quizzes" | "ask-ai";

const COURSE_TABS: { id: CourseTab; label: string }[] = [
  { id: "videos", label: "Videos" },
  { id: "transcripts", label: "Transcripts" },
  { id: "summaries", label: "Summaries" },
  { id: "flashcards", label: "Flashcards" },
  { id: "quizzes", label: "Quizzes" },
  { id: "ask-ai", label: "Ask AI" },
];

function formatDuration(totalSeconds: number | null): string {
  if (totalSeconds === null) return "";
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

function VideoRow({ video }: { video: Video }) {
  const unavailable = video.status === "unavailable";
  const badgeVariant =
    video.status === "ready"
      ? "success"
      : unavailable || video.status === "failed" || video.status === "rate_limited"
        ? "destructive"
        : "muted";
  const label =
    video.status === "ready"
      ? "Transcript ready"
      : video.status === "no_transcript"
        ? "No captions"
        : video.status === "rate_limited"
          ? "Rate limited"
          : video.status === "failed"
            ? "Extraction failed"
            : video.status.charAt(0).toUpperCase() + video.status.slice(1);

  return (
    <li className="flex items-center gap-4 py-3">
      <span className="w-8 shrink-0 text-right text-sm text-muted-foreground">
        {video.position + 1}
      </span>
      {video.thumbnail_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={video.thumbnail_url}
          alt=""
          loading="lazy"
          className="aspect-video w-28 shrink-0 rounded-md object-cover"
        />
      ) : (
        <div className="aspect-video w-28 shrink-0 rounded-md bg-muted" />
      )}
      <div className="min-w-0 flex-1">
        <p className="font-medium leading-snug">{video.title}</p>
        {video.duration_seconds !== null && (
          <p className="mt-0.5 text-sm text-muted-foreground">
            {formatDuration(video.duration_seconds)}
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {video.has_summary && <Badge variant="success">Summarized</Badge>}
        {(unavailable || video.status !== "pending") && (
          <Badge variant={badgeVariant}>{label}</Badge>
        )}
      </div>
    </li>
  );
}

function RenameControl({ course }: { course: CourseDetail }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(course.title);
  const [error, setError] = useState<string | null>(null);
  const mutation = useRenameCourse(course.id);

  function start() {
    setDraft(course.title);
    setError(null);
    setEditing(true);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const title = draft.trim();
    if (title === "") {
      setError("The title can't be empty.");
      return;
    }
    if (title === course.title) {
      setEditing(false);
      return;
    }

    try {
      await mutation.mutateAsync(title);
      setEditing(false);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(fieldErrorsFrom(err).title ?? err.message);
      } else {
        setError("Something went wrong. Please try again.");
      }
    }
  }

  if (!editing) {
    return (
      <Button variant="outline" onClick={start}>
        Rename
      </Button>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full max-w-md flex-col gap-2">
      <label htmlFor="course_title" className="sr-only">
        Course title
      </label>
      <Input
        id="course_title"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        maxLength={255}
        autoFocus
        disabled={mutation.isPending}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Saving…" : "Save"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => setEditing(false)}
          disabled={mutation.isPending}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}

function DeleteControl({ course }: { course: CourseDetail }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mutation = useDeleteCourse(course.id);

  async function handleDelete() {
    setError(null);
    try {
      await mutation.mutateAsync();
      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete this course.");
    }
  }

  if (!confirming) {
    return (
      <Button variant="outline" onClick={() => setConfirming(true)}>
        Delete
      </Button>
    );
  }

  const count = course.videos.length;
  return (
    <div className="flex w-full max-w-md flex-col gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3">
      <p className="text-sm font-medium text-destructive">
        Delete &ldquo;{course.title}&rdquo; and its {count} {count === 1 ? "video" : "videos"}?
        This can&apos;t be undone.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button variant="destructive" onClick={handleDelete} disabled={mutation.isPending}>
          {mutation.isPending ? "Deleting…" : "Yes, delete"}
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            setConfirming(false);
            setError(null);
          }}
          disabled={mutation.isPending}
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}

function CourseDetailContent() {
  const params = useParams<{ id: string }>();
  const courseId = params.id;
  const [activeTab, setActiveTab] = useState<CourseTab>("videos");
  const { data, error, isLoading, isFetching, refetch } = useCourse(courseId);

  const backLink = (
    <Link href="/dashboard" className="text-sm text-muted-foreground hover:underline">
      ← Back to dashboard
    </Link>
  );

  let body: React.ReactNode;

  if (isLoading) {
    body = <p className="text-sm text-muted-foreground">Loading course…</p>;
  } else if (error) {
    const notFound = error instanceof ApiError && error.status === 404;
    body = (
      <div role="alert" className="rounded-md bg-destructive/10 p-4 text-sm text-destructive">
        <p className="font-medium">
          {notFound
            ? "We couldn't find this course."
            : error instanceof Error
              ? error.message
              : "Could not load this course."}
        </p>
        {!notFound && (
          <Button
            variant="outline"
            className="mt-3"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            {isFetching ? "Trying…" : "Try again"}
          </Button>
        )}
      </div>
    );
  } else if (data) {
    const videos = [...data.videos].sort((a, b) => a.position - b.position);
    // Only videos with a known length are counted (unavailable ones have none).
    const totalSeconds = videos.reduce((sum, v) => sum + (v.duration_seconds ?? 0), 0);

    const readyTranscripts = videos.filter((v) => v.has_transcript || v.status === "ready").length;
    const summarizedCount = videos.filter((v) => v.has_summary).length;

    body = (
      <>
        <header className="flex flex-col gap-4 sm:flex-row sm:items-start">
          {data.thumbnail_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={data.thumbnail_url}
              alt=""
              className="aspect-video w-full rounded-lg object-cover sm:w-64"
            />
          )}
          <div className="flex min-w-0 flex-col gap-2">
            <h1 className="text-3xl font-bold tracking-tight">{data.title}</h1>
            <p className="text-sm text-muted-foreground">
              {videos.length} {videos.length === 1 ? "video" : "videos"}
              {totalSeconds > 0 && ` · total ${formatDuration(totalSeconds)}`}
              {videos.length > 0 &&
                ` · ${readyTranscripts}/${videos.length} transcripts · ${summarizedCount} summarized`}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Badge variant="muted" className="capitalize">
                {data.status}
              </Badge>
              {data.status_message && (
                <span className="text-xs text-muted-foreground">{data.status_message}</span>
              )}
              <a
                href={data.playlist_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-medium text-primary hover:underline"
              >
                Open on YouTube
              </a>
            </div>
            <div className="flex flex-wrap items-start gap-2 pt-1">
              <RenameControl course={data} />
              <DeleteControl course={data} />
            </div>
          </div>
        </header>

        <nav
          aria-label="Course sections"
          className="flex gap-1.5 overflow-x-auto border-b border-border pb-2"
        >
          {COURSE_TABS.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`shrink-0 rounded-md px-3.5 py-2 text-sm font-medium transition-colors ${
                  selected
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {activeTab === "videos" && (
          <section className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-semibold">Videos</h2>
              <Button
                variant="outline"
                className="text-xs"
                onClick={() => setActiveTab("transcripts")}
              >
                Manage Transcripts →
              </Button>
            </div>
            {videos.length === 0 ? (
              <Card>
                <CardContent className="pt-5 text-sm text-muted-foreground">
                  This course has no videos.
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent className="pt-2">
                  <ul className="divide-y divide-border">
                    {videos.map((video) => (
                      <VideoRow key={video.id} video={video} />
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}
          </section>
        )}

        {activeTab === "transcripts" && <TranscriptsTab course={data} />}

        {activeTab === "summaries" && (
          <SummariesTab course={data} onGoToTranscripts={() => setActiveTab("transcripts")} />
        )}

        {activeTab === "flashcards" && (
          <FlashcardsTab course={data} onGoToTranscripts={() => setActiveTab("transcripts")} />
        )}

        {activeTab === "quizzes" && (
          <QuizzesTab course={data} onGoToTranscripts={() => setActiveTab("transcripts")} />
        )}

        {activeTab === "ask-ai" && (
          <AskAiTab course={data} onGoToTranscripts={() => setActiveTab("transcripts")} />
        )}
      </>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-6 px-6 py-12">
      {backLink}
      {body}
    </main>
  );
}

export default function CourseDetailPage() {
  return (
    <RequireAuth>
      <CourseDetailContent />
    </RequireAuth>
  );
}