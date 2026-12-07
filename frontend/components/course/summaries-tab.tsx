"use client";

import { Check, Copy, Download, PencilLine, Plus, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import {
  useCourseSummaries,
  useDeleteVideoSummary,
  useGenerateCourseSummaries,
  useGenerateVideoSummary,
  useUpdateVideoSummary,
} from "@/hooks/use-course-learning";
import type { CourseDetail, VideoSummary } from "@/types/course";

function downloadMarkdown(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function SummaryMarkdown({ notes }: { notes: string }) {
  return (
    <div className="space-y-1.5 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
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
  );
}

function SummaryCard({
  courseId,
  summary,
  onRegenerate,
  isRegenerating,
  showNotesInline = false,
}: {
  courseId: string;
  summary: VideoSummary;
  onRegenerate: () => void;
  isRegenerating: boolean;
  showNotesInline?: boolean;
}) {
  const { showToast } = useToast();
  const updateMutation = useUpdateVideoSummary(courseId);
  const deleteMutation = useDeleteVideoSummary(courseId);
  const [notesOpen, setNotesOpen] = useState(showNotesInline);
  const [editingNotes, setEditingNotes] = useState(false);
  const [draftNotes, setDraftNotes] = useState(summary.structured_notes);
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isDemo = summary.generation_mode === "demo";
  const isManual = summary.generation_mode === "manual";

  async function handleCopy() {
    const text = [
      `# ${summary.video_title ?? "Video Summary"}`,
      "",
      "## Short Summary",
      summary.short_summary,
      "",
      "## Detailed Summary",
      summary.detailed_summary,
      "",
      "## Key Points",
      ...summary.key_points.map((p) => `- ${p}`),
      "",
      "## Structured Notes",
      summary.structured_notes,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      showToast("Summary copied to clipboard.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast("Could not access clipboard.", "error");
    }
  }

  function handleExport() {
    const md = [
      `# ${summary.video_title ?? "Video Summary"}`,
      "",
      summary.short_summary,
      "",
      "## Detailed Summary",
      summary.detailed_summary,
      "",
      "## Key Takeaways",
      ...summary.key_points.map((p) => `- ${p}`),
      "",
      summary.structured_notes,
    ].join("\n");
    const safeTitle =
      (summary.video_title ?? "summary").replace(/[^a-z0-9-_]+/gi, "_").slice(0, 50) || "summary";
    downloadMarkdown(`${safeTitle}.md`, md);
    showToast("Notes exported as Markdown.");
  }

  async function handleSaveNotes() {
    if (!draftNotes.trim()) return;
    try {
      await updateMutation.mutateAsync({
        videoId: summary.video_id,
        structured_notes: draftNotes.trim(),
      });
      setEditingNotes(false);
      showToast("Structured notes updated.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not save notes.", "error");
    }
  }

  async function handleDelete() {
    try {
      await deleteMutation.mutateAsync(summary.video_id);
      setConfirmDelete(false);
      showToast("Notes deleted.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not delete notes.", "error");
    }
  }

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
            <Badge variant={isDemo ? "warning" : isManual ? "primary" : "success"}>
              {isDemo
                ? "Demo Extractive Preview"
                : isManual
                  ? "Manual Notes"
                  : `AI · ${summary.model_name ?? "LLM"}`}
            </Badge>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <Button variant="outline" size="sm" onClick={handleCopy}>
            {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy"}
          </Button>
          <Button variant="outline" size="sm" onClick={handleExport}>
            <Download className="h-3.5 w-3.5" />
            Export
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={onRegenerate}
            disabled={isRegenerating}
          >
            <RefreshCw className={`h-3 w-3 ${isRegenerating ? "animate-spin" : ""}`} />
            {isRegenerating ? "Regenerating…" : "Regenerate"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-destructive"
            onClick={() => setConfirmDelete(true)}
            aria-label="Delete notes"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 bg-white dark:bg-card">
        <div className="rounded-xl border border-[#FFD1A1] bg-[#FFF0DF]/80 p-4 dark:border-orange/40 dark:bg-peach">
          <h4 className="text-xs font-bold uppercase tracking-wide text-[#9A4E08] dark:text-[#FFBE7B]">
            Short Summary
          </h4>
          <p className="mt-1.5 text-sm leading-relaxed text-foreground">{summary.short_summary}</p>
        </div>

        <div className="rounded-xl border border-border bg-white p-4 dark:bg-card">
          <h4 className="text-xs font-bold uppercase tracking-wide text-brand-deep">
            Detailed Summary
          </h4>
          <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-foreground">
            {summary.detailed_summary}
          </p>
        </div>

        {summary.key_points.length > 0 && (
          <div className="rounded-xl border border-border bg-white p-4 dark:bg-card">
            <h4 className="text-xs font-bold uppercase tracking-wide text-brand-deep">
              Key Takeaways
            </h4>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
              {summary.key_points.map((pt, idx) => (
                <li key={idx}>{pt}</li>
              ))}
            </ul>
          </div>
        )}

        {summary.concepts.length > 0 && (
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wide text-brand-deep">
              Important Concepts
            </h4>
            <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
              {summary.concepts.map((concept, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-[#CBE0FA] bg-[#F3F8FF] p-3.5 text-sm dark:border-border dark:bg-surface-blue"
                >
                  <p className="font-semibold text-brand-deep">{concept.term}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {concept.definition}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="rounded-xl border border-border bg-[#F3F8FF]/70 p-4 dark:bg-surface-blue/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-brand-deep">Structured Study Notes</h4>
            <div className="flex items-center gap-1.5">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDraftNotes(summary.structured_notes);
                  setEditingNotes((prev) => !prev);
                  setNotesOpen(true);
                }}
              >
                <PencilLine className="h-3.5 w-3.5" />
                {editingNotes ? "Cancel edit" : "Edit notes"}
              </Button>
              {!showNotesInline && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setNotesOpen((prev) => !prev)}
                >
                  {notesOpen ? "Hide notes" : "Show notes"}
                </Button>
              )}
            </div>
          </div>
          {notesOpen && (
            <div className="mt-3">
              {editingNotes ? (
                <div className="flex flex-col gap-2">
                  <Textarea
                    rows={10}
                    value={draftNotes}
                    onChange={(e) => setDraftNotes(e.target.value)}
                    disabled={updateMutation.isPending}
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      size="sm"
                      onClick={handleSaveNotes}
                      disabled={updateMutation.isPending || !draftNotes.trim()}
                    >
                      {updateMutation.isPending ? "Saving…" : "Save Notes"}
                    </Button>
                  </div>
                </div>
              ) : (
                <SummaryMarkdown notes={summary.structured_notes} />
              )}
            </div>
          )}
        </div>
      </CardContent>
      <ConfirmDialog
        open={confirmDelete}
        title="Delete notes and summary?"
        description={`Remove saved notes and summary for "${summary.video_title ?? "this video"}"? You can create new notes or regenerate the summary later.`}
        confirmLabel="Delete"
        destructive
        pending={deleteMutation.isPending}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </Card>
  );
}

export function SummariesTab({
  course,
  focusVideoId,
  notesOnly = false,
  onGoToTranscripts,
}: {
  course: CourseDetail;
  focusVideoId?: string;
  notesOnly?: boolean;
  onGoToTranscripts: () => void;
}) {
  const { showToast } = useToast();
  const { data: summaries, isLoading, error, refetch } = useCourseSummaries(course.id);
  const batchMutation = useGenerateCourseSummaries(course.id);
  const singleMutation = useGenerateVideoSummary(course.id);
  const saveManualNoteMutation = useUpdateVideoSummary(course.id);

  const [regeneratingVideoId, setRegeneratingVideoId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [batchStatus, setBatchStatus] = useState<string | null>(null);
  const [writingManual, setWritingManual] = useState(false);
  const [manualVideoId, setManualVideoId] = useState(focusVideoId ?? course.videos[0]?.id ?? "");
  const [manualNotesText, setManualNotesText] = useState("");

  const allReadyVideos = [...course.videos]
    .filter((v) => v.has_transcript || v.status === "ready")
    .sort((a, b) => a.position - b.position);

  const readyVideos = focusVideoId
    ? allReadyVideos.filter((v) => v.id === focusVideoId)
    : allReadyVideos;

  const filteredSummaries = (summaries ?? []).filter((s) =>
    focusVideoId ? s.video_id === focusVideoId : true,
  );
  const summaryByVideoId = new Map(filteredSummaries.map((s) => [s.video_id, s]));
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
      } else {
        showToast(`Generated ${res.generated_count} summary/summaries.`);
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
      showToast(force ? "Summary regenerated." : "Summary generated.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not generate video summary.");
    } finally {
      setRegeneratingVideoId(null);
    }
  }

  async function handleSaveManualNote(e: React.FormEvent) {
    e.preventDefault();
    const targetVideoId = focusVideoId ?? manualVideoId;
    if (!targetVideoId || !manualNotesText.trim()) return;
    setActionError(null);
    try {
      await saveManualNoteMutation.mutateAsync({
        videoId: targetVideoId,
        structured_notes: manualNotesText.trim(),
      });
      setWritingManual(false);
      setManualNotesText("");
      showToast("Study notes saved.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not save study notes.");
    }
  }

  return (
    <section className="flex flex-col gap-4">
      {notesOnly && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-3">
          <div>
            <p className="text-sm font-semibold">Manual Study Notes</p>
            <p className="text-xs text-muted-foreground">
              Write or update personal Markdown notes for any lecture, even without an AI summary.
            </p>
          </div>
          <Button
            size="sm"
            variant={writingManual ? "outline" : "primary"}
            onClick={() => setWritingManual((prev) => !prev)}
          >
            <Plus className="h-3.5 w-3.5" />
            {writingManual ? "Cancel" : "Write Notes"}
          </Button>
        </div>
      )}

      {writingManual && (
        <Card className="border-primary/30">
          <CardHeader>
            <CardTitle className="text-sm">Write Video Study Notes</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveManualNote} className="space-y-3">
              {!focusVideoId && (
                <select
                  value={manualVideoId}
                  onChange={(e) => setManualVideoId(e.target.value)}
                  className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm"
                >
                  {course.videos.map((v) => (
                    <option key={v.id} value={v.id}>
                      #{v.position + 1} · {v.title}
                    </option>
                  ))}
                </select>
              )}
              <Textarea
                rows={7}
                value={manualNotesText}
                onChange={(e) => setManualNotesText(e.target.value)}
                placeholder={"## Key Concepts\n- Concept 1\n- Concept 2"}
                required
              />
              <div className="flex justify-end gap-2">
                <Button type="submit" size="sm" disabled={saveManualNoteMutation.isPending}>
                  {saveManualNoteMutation.isPending ? "Saving…" : "Save Study Notes"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
      {!focusVideoId && (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                {notesOnly ? "Course Study Notes" : "AI Summaries & Structured Notes"}
              </CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">
                {filteredSummaries.length} of {readyVideos.length} ready video(s) summarized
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
                {filteredSummaries.length > 0 && (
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
      )}

      {focusVideoId && actionError && (
        <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {actionError}
        </p>
      )}

      {isLoading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : error ? (
        <div role="alert" className="rounded-md bg-destructive/10 p-4 text-sm text-destructive">
          <p>{error instanceof Error ? error.message : "Could not load summaries."}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => refetch()}>
            Try again
          </Button>
        </div>
      ) : readyVideos.length === 0 && filteredSummaries.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="No ready transcripts yet"
          description="Extract a usable spoken transcript first to generate AI summaries, or click Write Notes above to add manual study notes."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" onClick={onGoToTranscripts}>
                Go to Transcript
              </Button>
              <Button onClick={() => setWritingManual(true)}>
                <Plus className="h-4 w-4" />
                Write Manual Notes
              </Button>
            </div>
          }
        />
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
                          size="sm"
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

          {filteredSummaries.map((summary) => (
            <SummaryCard
              key={summary.id}
              courseId={course.id}
              summary={summary}
              showNotesInline={notesOnly || Boolean(focusVideoId)}
              isRegenerating={regeneratingVideoId === summary.video_id}
              onRegenerate={() => handleOne(summary.video_id, true)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
