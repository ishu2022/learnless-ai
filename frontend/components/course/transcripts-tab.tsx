"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  PencilLine,
  RefreshCw,
  Search,
} from "lucide-react";
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import {
  useExtractTranscripts,
  useRetryTranscript,
  useSaveManualTranscript,
  useVideoTranscript,
} from "@/hooks/use-course-learning";
import type { CourseDetail, Video } from "@/types/course";

function statusVariant(status: string): "success" | "destructive" | "warning" | "muted" {
  if (status === "ready") return "success";
  if (status === "rate_limited") return "warning";
  if (status === "failed" || status === "unavailable") return "destructive";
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

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function VideoTranscriptPanel({
  courseId,
  video,
  onSeekTimestamp,
}: {
  courseId: string;
  video: Video;
  onSeekTimestamp?: (seconds: number) => void;
}) {
  const { showToast } = useToast();
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"segments" | "full">("segments");
  const [copied, setCopied] = useState(false);
  const { data, isLoading, error, refetch } = useVideoTranscript(courseId, video.id, true);

  if (isLoading) {
    return <p className="py-3 text-sm text-muted-foreground">Loading transcript…</p>;
  }

  if (error || !data) {
    return (
      <div className="mt-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
        <p>{error instanceof Error ? error.message : "Could not load transcript."}</p>
        <Button variant="outline" size="sm" className="mt-2" onClick={() => refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  const query = search.trim().toLowerCase();
  const filteredSegments = query
    ? data.segments.filter((s) => s.text.toLowerCase().includes(query))
    : data.segments;

  async function handleCopy() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.full_text);
      setCopied(true);
      showToast("Transcript copied to clipboard.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast("Could not access clipboard.", "error");
    }
  }

  function handleDownload() {
    if (!data) return;
    const content = data.segments.length
      ? data.segments.map((s) => `[${formatTime(s.start)}] ${s.text}`).join("\n")
      : data.full_text;
    const safeTitle = video.title.replace(/[^a-z0-9-_]+/gi, "_").slice(0, 60) || "transcript";
    downloadTextFile(`${safeTitle}.txt`, content);
    showToast("Transcript downloaded.");
  }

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

        <div className="flex flex-wrap items-center gap-1.5">
          <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
            {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy"}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={handleDownload}>
            <Download className="h-3.5 w-3.5" />
            Download
          </Button>
          <Button
            type="button"
            size="sm"
            variant={viewMode === "segments" ? "primary" : "outline"}
            onClick={() => setViewMode("segments")}
          >
            Timestamps
          </Button>
          <Button
            type="button"
            size="sm"
            variant={viewMode === "full" ? "primary" : "outline"}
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
        <p className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-md bg-background p-4 text-sm leading-relaxed">
          {data.full_text}
        </p>
      ) : filteredSegments.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No transcript lines match &ldquo;{search}&rdquo;.
        </p>
      ) : (
        <ul className="max-h-96 divide-y divide-border overflow-y-auto rounded-md bg-background px-3">
          {filteredSegments.map((seg, idx) => (
            <li key={`${seg.start}-${idx}`} className="flex items-start gap-3 py-2 text-sm">
              {onSeekTimestamp ? (
                <button
                  type="button"
                  onClick={() => onSeekTimestamp(Math.floor(seg.start))}
                  className="shrink-0 rounded bg-accent px-1.5 py-0.5 font-mono text-xs font-medium text-accent-foreground hover:opacity-85"
                >
                  {formatTime(seg.start)}
                </button>
              ) : (
                <a
                  href={`https://www.youtube.com/watch?v=${video.youtube_video_id}&t=${Math.floor(seg.start)}s`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 font-mono text-xs font-medium text-primary hover:underline"
                >
                  {formatTime(seg.start)}
                </a>
              )}
              <span className="leading-relaxed">{seg.text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ManualTranscriptEditor({
  courseId,
  videoId,
  onSaved,
}: {
  courseId: string;
  videoId: string;
  onSaved: () => void;
}) {
  const { showToast } = useToast();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const mutation = useSaveManualTranscript(courseId);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = text.trim();
    if (trimmed.length < 30) {
      setError("Please enter at least 30 characters of spoken transcript text.");
      return;
    }
    try {
      await mutation.mutateAsync({ videoId, fullText: trimmed });
      showToast("Manual transcript saved.");
      setText("");
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save manual transcript.");
    }
  }

  return (
    <form
      onSubmit={handleSave}
      className="mt-3 flex flex-col gap-2.5 rounded-md border border-border bg-muted/30 p-3"
    >
      <label htmlFor={`manual-tx-${videoId}`} className="text-xs font-semibold">
        Paste manual transcript (fallback when captions are disabled or limited)
      </label>
      <Textarea
        id={`manual-tx-${videoId}`}
        rows={5}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Paste the lecture transcript or captions here (minimum 8 words)…"
        disabled={mutation.isPending}
      />
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onSaved} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={mutation.isPending}>
          {mutation.isPending ? "Saving…" : "Save Transcript"}
        </Button>
      </div>
    </form>
  );
}

export function TranscriptsTab({
  course,
  focusVideoId,
  onSeekTimestamp,
}: {
  course: CourseDetail;
  focusVideoId?: string;
  onSeekTimestamp?: (seconds: number) => void;
}) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [expandedVideoId, setExpandedVideoId] = useState<string | null>(focusVideoId ?? null);
  const [manualEditorId, setManualEditorId] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [batchMessage, setBatchMessage] = useState<string | null>(null);
  const [rateLimitedNotice, setRateLimitedNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const extractMutation = useExtractTranscripts(course.id);
  const retryMutation = useRetryTranscript(course.id);

  const allVideos = [...course.videos].sort((a, b) => a.position - b.position);
  const videos = focusVideoId ? allVideos.filter((v) => v.id === focusVideoId) : allVideos;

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
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasFutureTimers]);

  const courseCooldownSec = secondsUntil(course.extraction_cooldown_until, nowMs);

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
          "YouTube is temporarily limiting caption requests. Extraction paused safely — please wait for the cooldown before trying again.",
        );
      } else {
        const msg = `Processed ${res.processed_count} video(s): ${res.ready_count} ready, ${res.no_transcript_count} no captions, ${res.rate_limited_count} rate limited, ${res.failed_count} failed.`;
        setBatchMessage(msg);
        showToast("Transcript extraction complete.");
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
      } else if (res.video.status === "ready") {
        showToast("Transcript extracted successfully.");
        setExpandedVideoId(videoId);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Retry failed.");
    } finally {
      setRetryingId(null);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      {!focusVideoId && (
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
              tracks. Existing transcripts are always preserved.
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
      )}

      {focusVideoId && (rateLimitedNotice || bannerError) && (
        <div role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {rateLimitedNotice || bannerError}
        </div>
      )}

      {videos.length === 0 ? (
        <Card>
          <CardContent className="pt-5 text-sm text-muted-foreground">
            This course has no videos.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="pt-3">
            <ul className="divide-y divide-border">
              {videos.map((video) => {
                const isExpanded = focusVideoId ? video.has_transcript || video.status === "ready" : expandedVideoId === video.id;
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

                        {canView && !focusVideoId && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setExpandedVideoId(isExpanded ? null : video.id)}
                          >
                            {isExpanded ? "Hide Transcript" : "View Transcript"}
                          </Button>
                        )}

                        {retryAllowed && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isRetrying || extractMutation.isPending || retryingId !== null}
                            onClick={() => handleRetry(video.id)}
                          >
                            <RefreshCw className={`h-3 w-3 ${isRetrying ? "animate-spin" : ""}`} />
                            {isRetrying
                              ? "Retrying…"
                              : video.status === "pending"
                                ? "Extract Transcript"
                                : "Retry"}
                          </Button>
                        )}

                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setManualEditorId(manualEditorId === video.id ? null : video.id)
                          }
                        >
                          <PencilLine className="h-3.5 w-3.5" />
                          {canView ? "Edit" : "Paste Manual"}
                        </Button>
                      </div>
                    </div>

                    {manualEditorId === video.id && (
                      <ManualTranscriptEditor
                        courseId={course.id}
                        videoId={video.id}
                        onSaved={() => setManualEditorId(null)}
                      />
                    )}

                    {isExpanded && (
                      <VideoTranscriptPanel
                        courseId={course.id}
                        video={video}
                        onSeekTimestamp={onSeekTimestamp}
                      />
                    )}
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
