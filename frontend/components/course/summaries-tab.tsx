"use client";

import { RefreshCw, Sparkles } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  useCourseSummaries,
  useGenerateCourseSummaries,
  useGenerateVideoSummary,
} from "@/hooks/use-course-learning";
import type { CourseDetail, VideoSummary } from "@/types/course";

function StructuredNotesBlock({ notes }: { notes: string }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-md border border-border bg-muted/30 p-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">Structured Notes</h4>
        <Button
          variant="outline"
          className="px-2.5 py-1 text-xs"
          onClick={() => setOpen((prev) => !prev)}
        >
          {open ? "Hide notes" : "Show notes"}
        </Button>
      </div>
      {open && (
        <div className="mt-3 space-y-1.5 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
          {notes.split("\n").map((line, i) => {
            if (line.startsWith("### ")) {
              return (
                <h5 key={i} className="pt-2 text-sm font-semibold">
                  {line.replace(/^###\s+/, "")}
                </h5>
              );
            }
            if (line.startsWith("## ")) {
              return (
                <h4 key={i} className="pt-2 text-base font-semibold">
                  {line.replace(/^##\s+/, "")}
                </h4>
              );
            }
            if (line.startsWith("- ")) {
              return (
                <p key={i} className="pl-3">
                  • {line.slice(2)}
                </p>
              );
            }
            return <p key={i}>{line}</p>;
          })}
        </div>
      )}
    </div>
  );
}

function SummaryCard({
  summary,
  onRegenerate,
  isRegenerating,
}: {
  summary: VideoSummary;
  onRegenerate: () => void;
  isRegenerating: boolean;
}) {
  const isDemo = summary.generation_mode === "demo";

  return (
    <Card>
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {summary.video_position !== null && (
              <span className="text-xs font-medium text-muted-foreground">
                #{summary.video_position + 1}
              </span>
            )}
            <CardTitle>{summary.video_title ?? "Video Summary"}</CardTitle>
            <Badge variant={isDemo ? "muted" : "success"}>
              {isDemo ? "Demo Extractive Preview" : `AI · ${summary.model_name ?? "LLM"}`}
            </Badge>
          </div>
        </div>
        <Button
          variant="outline"
          className="shrink-0 gap-1.5 px-3 py-1.5 text-xs"
          onClick={onRegenerate}
          disabled={isRegenerating}
        >
          <RefreshCw className={`h-3 w-3 ${isRegenerating ? "animate-spin" : ""}`} />
          {isRegenerating ? "Regenerating…" : "Regenerate"}
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Short Summary
          </h4>
          <p className="mt-1 text-sm leading-relaxed">{summary.short_summary}</p>
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Detailed Summary
          </h4>
          <p className="mt-1 whitespace-pre-line text-sm leading-relaxed">
            {summary.detailed_summary}
          </p>
        </div>

        {summary.key_points.length > 0 && (
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Important Points
            </h4>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm leading-relaxed">
              {summary.key_points.map((pt, idx) => (
                <li key={idx}>{pt}</li>
              ))}
            </ul>
          </div>
        )}

        {summary.concepts.length > 0 && (
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Key Concepts
            </h4>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {summary.concepts.map((concept, idx) => (
                <div key={idx} className="rounded-md border border-border bg-muted/40 p-3 text-sm">
                  <p className="font-semibold">{concept.term}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {concept.definition}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        <StructuredNotesBlock notes={summary.structured_notes} />
      </CardContent>
    </Card>
  );
}

export function SummariesTab({
  course,
  onGoToTranscripts,
}: {
  course: CourseDetail;
  onGoToTranscripts: () => void;
}) {
  const { data: summaries, isLoading, error, refetch } = useCourseSummaries(course.id);
  const batchMutation = useGenerateCourseSummaries(course.id);
  const singleMutation = useGenerateVideoSummary(course.id);

  const [regeneratingVideoId, setRegeneratingVideoId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [batchStatus, setBatchStatus] = useState<string | null>(null);

  const readyVideos = [...course.videos]
    .filter((v) => v.has_transcript || v.status === "ready")
    .sort((a, b) => a.position - b.position);

  const summaryByVideoId = new Map((summaries ?? []).map((s) => [s.video_id, s]));
  const missingSummaryVideos = readyVideos.filter((v) => !summaryByVideoId.has(v.id));

  async function handleGenerateAll(force: boolean) {
    setActionError(null);
    setBatchStatus(null);
    try {
      const res = await batchMutation.mutateAsync(force);
      const parts = [
        `${res.generated_count} generated`,
        `${res.skipped_count} skipped`,
        `${res.failed_count} failed`,
      ];
      setBatchStatus(parts.join(" · "));
      if (res.errors.length > 0) {
        setActionError(res.errors.join(" | "));
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not generate summaries.");
    }
  }

  async function handleOne(videoId: string, force: boolean) {
    setActionError(null);
    setRegeneratingVideoId(videoId);
    try {
      await singleMutation.mutateAsync({ videoId, force });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not generate video summary.");
    } finally {
      setRegeneratingVideoId(null);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              AI Summaries &amp; Structured Notes
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              {summaries?.length ?? 0} of {readyVideos.length} ready video(s) summarized
            </p>
          </div>

          {readyVideos.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => handleGenerateAll(false)}
                disabled={batchMutation.isPending || missingSummaryVideos.length === 0}
              >
                {batchMutation.isPending ? "Generating…" : "Generate Missing Summaries"}
              </Button>
              {(summaries?.length ?? 0) > 0 && (
                <Button
                  variant="outline"
                  onClick={() => handleGenerateAll(true)}
                  disabled={batchMutation.isPending}
                >
                  Regenerate All
                </Button>
              )}
            </div>
          )}
        </CardHeader>

        {(batchStatus || actionError) && (
          <CardContent className="flex flex-col gap-2">
            {batchStatus && (
              <p role="status" className="rounded-md bg-success/10 p-3 text-sm text-success">
                {batchStatus}
              </p>
            )}
            {actionError && (
              <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                {actionError}
              </p>
            )}
          </CardContent>
        )}
      </Card>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading summaries…</p>
      ) : error ? (
        <div role="alert" className="rounded-md bg-destructive/10 p-4 text-sm text-destructive">
          <p>{error instanceof Error ? error.message : "Could not load summaries."}</p>
          <Button variant="outline" className="mt-2" onClick={() => refetch()}>
            Try again
          </Button>
        </div>
      ) : readyVideos.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3 pt-5 text-sm text-muted-foreground">
            <p>
              No video transcripts are ready yet. Extract at least one transcript before generating
              summaries and notes.
            </p>
            <Button variant="outline" onClick={onGoToTranscripts}>
              Go to Transcripts
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {missingSummaryVideos.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Videos awaiting summaries</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-y divide-border">
                  {missingSummaryVideos.map((video) => {
                    const busy = regeneratingVideoId === video.id;
                    return (
                      <li
                        key={video.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                      >
                        <span>
                          <span className="mr-2 text-xs text-muted-foreground">
                            #{video.position + 1}
                          </span>
                          {video.title}
                        </span>
                        <Button
                          variant="outline"
                          className="px-3 py-1 text-xs"
                          disabled={busy || batchMutation.isPending}
                          onClick={() => handleOne(video.id, false)}
                        >
                          {busy ? "Generating…" : "Generate Summary"}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          )}

          {summaries &&
            summaries.map((summary) => (
              <SummaryCard
                key={summary.id}
                summary={summary}
                isRegenerating={regeneratingVideoId === summary.video_id}
                onRegenerate={() => handleOne(summary.video_id, true)}
              />
            ))}
        </div>
      )}
    </section>
  );
}
