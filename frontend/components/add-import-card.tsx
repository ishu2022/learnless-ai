"use client";

import { Film, ListVideo, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import {
  useCreateCourse,
  useImportSingleVideo,
  usePreviewYouTube,
} from "@/hooks/use-courses";
import { ApiError } from "@/lib/api";
import { fieldErrorsFrom } from "@/lib/form-errors";
import type { YouTubePreview } from "@/types/course";

function formatDuration(totalSeconds: number | null): string {
  if (!totalSeconds) return "";
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`;
}

export function AddImportCard({
  defaultMode = "video",
  onImported,
}: {
  defaultMode?: "video" | "playlist";
  onImported?: () => void;
}) {
  const router = useRouter();
  const { showToast } = useToast();

  const [mode, setMode] = useState<"video" | "playlist">(defaultMode);
  const [url, setUrl] = useState("");
  const [customTitle, setCustomTitle] = useState("");
  const [preview, setPreview] = useState<YouTubePreview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const previewMutation = usePreviewYouTube();
  const videoMutation = useImportSingleVideo();
  const playlistMutation = useCreateCourse();

  const isBusy =
    previewMutation.isPending || videoMutation.isPending || playlistMutation.isPending;

  function detectKind(raw: string): "video" | "playlist" {
    const trimmed = raw.trim();
    if (trimmed.includes("/playlist") || (trimmed.includes("list=") && !trimmed.includes("list=RD"))) {
      return "playlist";
    }
    return mode;
  }

  async function handlePreview() {
    const trimmed = url.trim();
    if (!trimmed) {
      setError("Please paste a YouTube video or playlist link.");
      return;
    }
    setError(null);
    try {
      const data = await previewMutation.mutateAsync(trimmed);
      setPreview(data);
      setMode(data.kind);
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : "Could not preview this YouTube link.");
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const trimmed = url.trim();
    if (!trimmed) {
      setError("Please paste a YouTube link.");
      return;
    }

    const effectiveMode = preview?.kind ?? detectKind(trimmed);
    try {
      if (effectiveMode === "playlist") {
        const course = await playlistMutation.mutateAsync(trimmed);
        showToast(`Imported playlist "${course.title}" (${course.videos.length} videos).`);
        setUrl("");
        setCustomTitle("");
        setPreview(null);
        onImported?.();
        router.push(`/courses/${course.id}`);
      } else {
        const course = await videoMutation.mutateAsync({
          videoUrl: trimmed,
          title: customTitle.trim() || undefined,
        });
        showToast(`Imported "${course.title}". Opening video workspace…`);
        setUrl("");
        setCustomTitle("");
        setPreview(null);
        onImported?.();
        const firstVideo = course.videos[0];
        if (firstVideo) {
          router.push(`/courses/${course.id}/videos/${firstVideo.id}`);
        } else {
          router.push(`/courses/${course.id}`);
        }
      }
    } catch (err) {
      if (err instanceof ApiError) {
        const fields = fieldErrorsFrom(err);
        setError(fields.playlist_url ?? fields.video_url ?? err.message);
      } else {
        setError("Something went wrong. Please try again.");
      }
    }
  }

  return (
    <Card id="import">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            Import YouTube Video or Playlist
          </CardTitle>
          <CardDescription>
            Paste a single YouTube lecture URL for an instant learning workspace, or a full playlist
            to build a structured course.
          </CardDescription>
        </div>
        <div className="inline-flex rounded-lg border border-border bg-[#EAF3FF] p-1 dark:bg-muted/50">
          <button
            type="button"
            onClick={() => {
              setMode("video");
              setPreview(null);
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              mode === "video"
                ? "bg-[#2463A6] text-white shadow-sm"
                : "text-brand-deep/75 hover:text-[#174A83] dark:text-muted-foreground"
            }`}
          >
            <Film className="h-3.5 w-3.5" />
            Single Video
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("playlist");
              setPreview(null);
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              mode === "playlist"
                ? "bg-[#2463A6] text-white shadow-sm"
                : "text-brand-deep/75 hover:text-[#174A83] dark:text-muted-foreground"
            }`}
          >
            <ListVideo className="h-3.5 w-3.5" />
            Playlist Course
          </button>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1">
              <FormField
                id="youtube_url"
                label={mode === "video" ? "YouTube video URL" : "YouTube playlist URL"}
                error={error ?? undefined}
              >
                <Input
                  id="youtube_url"
                  name="youtube_url"
                  type="text"
                  placeholder={
                    mode === "video"
                      ? "https://www.youtube.com/watch?v=... or https://youtu.be/..."
                      : "https://www.youtube.com/playlist?list=..."
                  }
                  required
                  maxLength={2048}
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value);
                    setPreview(null);
                    if (error) setError(null);
                  }}
                  disabled={isBusy}
                />
              </FormField>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={handlePreview}
                disabled={isBusy || url.trim() === ""}
              >
                {previewMutation.isPending ? "Checking…" : "Preview"}
              </Button>
              <Button type="submit" disabled={isBusy || url.trim() === ""}>
                {videoMutation.isPending || playlistMutation.isPending
                  ? "Importing…"
                  : mode === "video"
                    ? "Import Video"
                    : "Import Playlist"}
              </Button>
            </div>
          </div>

          {mode === "video" && (
            <div className="max-w-md">
              <label htmlFor="custom_video_title" className="text-xs font-medium text-muted-foreground">
                Optional workspace title (uses YouTube title if empty)
              </label>
              <Input
                id="custom_video_title"
                type="text"
                placeholder="e.g., Lecture 1: Attention Mechanism"
                maxLength={255}
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                disabled={isBusy}
                className="mt-1"
              />
            </div>
          )}

          {preview && (
            <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-3 sm:flex-row sm:items-center">
              {preview.thumbnail_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={preview.thumbnail_url}
                  alt=""
                  className="aspect-video w-full rounded-md object-cover sm:w-40"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="primary" className="capitalize">
                    {preview.kind}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {preview.kind === "playlist"
                      ? `${preview.video_count} videos`
                      : preview.duration_seconds
                        ? `Duration ${formatDuration(preview.duration_seconds)}`
                        : "Ready to import"}
                  </span>
                </div>
                <p className="mt-1 truncate text-sm font-semibold">{preview.title}</p>
              </div>
            </div>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
