"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Clock, ExternalLink, FileText, RefreshCw, Search } from "lucide-react";
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  useExtractTranscripts,
  useRetryTranscript,
  useVideoTranscript,
} from "@/hooks/use-course-learning";
import type { CourseDetail, Video } from "@/types/course";

function statusVariant(status: string): "success" | "destructive" | "muted" {
  if (status === "ready") return "success";
  if (status === "failed" || status === "unavailable" || status === "rate_limited") {
    return "destructive";
  }
  return "muted";
}

function statusLabel(status: string): string {
  switch (status) {
    case "ready":
      return "Transcript ready";
    case "processing":
      return "Processing";
    case "no_transcript":
      return "No captions available";
    case "rate_limited":
      return "Rate limited";
    case "failed":
      return "Extraction failed";
    case "unavailable":
      return "Unavailable";
    default:
      return "Pending";
  }
}

function defaultStatusMessage(video: Video): string | null {
  if (video.transcript_error) return video.transcript_error;
  switch (video.status) {
    case "ready":
      return null;
    case "no_transcript":
      return "No captions available for this video.";
    case "rate_limited":
      return "YouTube is temporarily limiting caption requests. Please wait before trying again.";
    case "failed":
      return "Transcript extraction failed.";
    case "unavailable":
      return "This video is unavailable on YouTube.";
    case "processing":
      return "Extracting captions…";
    default:
      return null;
  }
}

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function formatCountdown(seconds: number): string {
  if (seconds <= 0) return "0s";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

function secondsUntil(iso: string | null | undefined, nowMs: number): number {
  if (!iso) return 0;
  const target = Date.parse(iso);
  if (Number.isNaN(target) || target <= nowMs) return 0;
  return Math.ceil((target - nowMs) / 1000);
}

function VideoTranscriptPanel({
  courseId,
  video,
}: {
  courseId: string;
  video: Video;
}) {
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"segments" | "full">("segments");
  const { data, isLoading, error, refetch } = useVideoTranscript(courseId, video.id, true);

  if (isLoading) {
    return <p className="py-3 text-sm text-muted-foreground">Loading transcript…</p>;
  }

  if (error || !data) {
    return (
      <div className="mt-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
        <p>{error instanceof Error ? error.message : "Could not load transcript."}</p>
        <Button variant="outline" className="mt-2" onClick={() => refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  const query = search.trim().toLowerCase();
  const filteredSegments = query
    ? data.segments.filter((s) => s.text.toLowerCase().includes(query))
    : data.segments;

  return (
    <div className="mt-3 flex flex-col gap-3 rounded-md border border-border bg-muted/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {data.language && <Badge variant="muted">Language: {data.language}</Badge>}
          <Badge variant="muted">
            {data.is_auto_generated ? "Auto-generated captions" : "Manual captions"}
          </Badge>
          <span>{data.word_count.toLocaleString()} words</span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant={viewMode === "segments" ? "primary" : "outline"}
            className="px-3 py-1 text-xs"
            onClick={() => setViewMode("segments")}
          >
            Timestamps
          </Button>
          <Button
            type="button"
            variant={viewMode === "full" ? "primary" : "outline"}
            className="px-3 py-1 text-xs"
            onClick={() => setViewMode("full")}
          >
            Full text
          </Button>
        </div>
      </div>

      {viewMode === "segments" && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search inside transcript…"
            className="pl-9"
          />
        </div>
      )}

      {viewMode === "full" ? (
        <p className="max-h-80 overflow-y-auto whitespace-pre-wrap rounded-md bg-background p-3 text-sm leading-relaxed">
          {data.full_text}
        </p>
      ) : filteredSegments.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No transcript lines match &ldquo;{search}&rdquo;.
        </p>
      ) : (
        <ul className="max-h-80 divide-y divide-border overflow-y-auto rounded-md bg-background px-3">
          {filteredSegments.map((seg, idx) => (
            <li key={`${seg.start}-${idx}`} className="flex items-start gap-3 py-2 text-sm">
              <a
                href={`https://www.youtube.com/watch?v=${video.youtube_video_id}&t=${Math.floor(seg.start)}s`}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 font-mono text-xs font-medium text-primary hover:underline"
              >
                {formatTime(seg.start)}
              </a>
              <span className="leading-relaxed">{seg.text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function TranscriptsTab({ course }: { course: CourseDetail }) {
  const queryClient = useQueryClient();
  const [expandedVideoId, setExpandedVideoId] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [batchMessage, setBatchMessage] = useState<string | null>(null);
  const [rateLimitedNotice, setRateLimitedNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const extractMutation = useExtractTranscripts(course.id);
  const retryMutation = useRetryTranscript(course.id);

  const videos = [...course.videos].sort((a, b) => a.position - b.position);
  const readyCount = videos.filter((v) => v.status === "ready").length;
  const noTxCount = videos.filter((v) => v.status === "no_transcript").length;
  const unavailableCount = videos.filter((v) => v.status === "unavailable").length;
  const rateLimitedCount = videos.filter((v) => v.status === "rate_limited").length;
  const failedCount = videos.filter((v) => v.status === "failed").length;
  const pendingCount = videos.filter(
    (v) => v.status === "pending" || v.status === "processing",
  ).length;

  const hasFutureTimers =
    secondsUntil(course.extraction_cooldown_until, nowMs) > 0 ||
    videos.some((v) => secondsUntil(v.next_retry_at, nowMs) > 0);

  useEffect(() => {
    if (!hasFutureTimers) return;
    const id = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
    }, 1000);
    return () => clearInterval(id);
  }, [hasFutureTimers]);

  const courseCooldownSec = secondsUntil(course.extraction_cooldown_until, nowMs);

  // Refresh course once cooldown reaches 0 so server-evaluated can_retry updates cleanly.
  useEffect(() => {
    if (course.extraction_cooldown_until && courseCooldownSec === 0) {
      queryClient.invalidateQueries({ queryKey: ["course"] });
    }
  }, [course.extraction_cooldown_until, courseCooldownSec, queryClient]);

  const extractableCount = videos.filter(
    (v) =>
      v.status === "pending" ||
      v.status === "failed" ||
      v.status === "rate_limited",
  ).length;

  async function handleExtract(force = false) {
    setBannerError(null);
    setBatchMessage(null);
    setRateLimitedNotice(null);
    try {
      const res = await extractMutation.mutateAsync(force);
      setNowMs(Date.now());
      if (res.rate_limited) {
        setRateLimitedNotice(
          "YouTube is temporarily limiting caption requests. Extraction paused safely to protect your IP—please wait for the cooldown before trying again.",
        );
      } else {
        setBatchMessage(
          `Processed ${res.processed_count} video(s): ${res.ready_count} ready, ${res.no_transcript_count} no captions, ${res.rate_limited_count} rate limited, ${res.failed_count} failed.`,
        );
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Could not extract transcripts.");
    }
  }

  async function handleRetry(videoId: string) {
    setBannerError(null);
    setRateLimitedNotice(null);
    setRetryingId(videoId);
    try {
      const res = await retryMutation.mutateAsync(videoId);
      setNowMs(Date.now());
      if (res.video.status === "rate_limited") {
        setRateLimitedNotice(
          "YouTube is temporarily limiting caption requests. Please wait before trying again.",
        );
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Retry failed.");
    } finally {
      setRetryingId(null);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-primary" />
              Video Transcripts
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              {readyCount} ready · {pendingCount} pending · {noTxCount} no captions
              {unavailableCount > 0 ? ` · ${unavailableCount} unavailable` : ""}
              {rateLimitedCount > 0 ? ` · ${rateLimitedCount} rate limited` : ""} · {failedCount}{" "}
              failed
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => handleExtract(false)}
              disabled={
                extractMutation.isPending ||
                retryingId !== null ||
                videos.length === 0 ||
                extractableCount === 0 ||
                courseCooldownSec > 0
              }
            >
              {extractMutation.isPending
                ? "Extracting…"
                : courseCooldownSec > 0
                  ? `Cooldown (${formatCountdown(courseCooldownSec)})`
                  : "Extract Transcripts"}
            </Button>
            {readyCount > 0 && (
              <Button
                variant="outline"
                onClick={() => handleExtract(true)}
                disabled={
                  extractMutation.isPending ||
                  retryingId !== null ||
                  courseCooldownSec > 0
                }
              >
                Re-extract All
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p className="text-xs text-muted-foreground">
            Captions are fetched sequentially with safe pacing from YouTube&apos;s public caption
            tracks. Existing transcripts are always preserved. If YouTube temporarily limits
            requests, extraction pauses automatically until the cooldown ends.
          </p>

          {courseCooldownSec > 0 && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-md border border-border bg-muted/60 p-3 text-sm"
            >
              <Clock className="h-4 w-4 shrink-0 text-primary" />
              <span>
                Cooldown active. Retry available in{" "}
                <strong>{formatCountdown(courseCooldownSec)}</strong>.
              </span>
            </div>
          )}

          {rateLimitedNotice && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{rateLimitedNotice}</span>
            </div>
          )}

          {batchMessage && (
            <p role="status" className="rounded-md bg-success/10 p-3 text-sm text-success">
              {batchMessage}
            </p>
          )}

          {bannerError && (
            <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {bannerError}
            </p>
          )}
        </CardContent>
      </Card>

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
              {videos.map((video) => {
                const isExpanded = expandedVideoId === video.id;
                const canView = video.has_transcript || video.status === "ready";
                const isRetrying = retryingId === video.id;
                const videoCooldownSec = secondsUntil(video.next_retry_at, nowMs);
                const retryAllowed = video.can_retry && videoCooldownSec === 0;
                const msg = defaultStatusMessage(video);

                const showBlockedNote =
                  !retryAllowed &&
                  video.status !== "ready" &&
                  video.status !== "no_transcript" &&
                  video.status !== "unavailable" &&
                  video.status !== "processing";

                return (
                  <li key={video.id} className="py-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-medium text-muted-foreground">
                            #{video.position + 1}
                          </span>
                          <p className="font-medium leading-snug">{video.title}</p>
                          <Badge variant={statusVariant(video.status)}>
                            {isRetrying ? "Processing" : statusLabel(video.status)}
                          </Badge>
                        </div>
                        {msg && <p className="mt-1 text-xs text-muted-foreground">{msg}</p>}
                        {showBlockedNote && (
                          <p className="mt-1 text-xs text-muted-foreground">
                            {videoCooldownSec > 0
                              ? `Retry available after cooldown (${formatCountdown(videoCooldownSec)})`
                              : video.retry_blocked_reason}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <a
                          href={`https://www.youtube.com/watch?v=${video.youtube_video_id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
                        >
                          YouTube
                          <ExternalLink className="h-3 w-3" />
                        </a>

                        {canView && (
                          <Button
                            variant="outline"
                            className="px-3 py-1.5 text-xs"
                            onClick={() => setExpandedVideoId(isExpanded ? null : video.id)}
                          >
                            {isExpanded ? "Hide Transcript" : "View Transcript"}
                          </Button>
                        )}

                        {retryAllowed && (
                          <Button
                            variant="outline"
                            className="gap-1.5 px-3 py-1.5 text-xs"
                            disabled={isRetrying || extractMutation.isPending || retryingId !== null}
                            onClick={() => handleRetry(video.id)}
                          >
                            <RefreshCw className={`h-3 w-3 ${isRetrying ? "animate-spin" : ""}`} />
                            {isRetrying ? "Retrying…" : "Retry"}
                          </Button>
                        )}
                      </div>
                    </div>

                    {isExpanded && <VideoTranscriptPanel courseId={course.id} video={video} />}
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
