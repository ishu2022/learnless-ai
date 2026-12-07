"use client";

import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  PencilLine,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { SummaryMarkdown } from "@/components/course/summaries-tab";
import { AppShell } from "@/components/layout/app-shell";
import { RequireAuth } from "@/components/require-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import {
  useDeleteVideoSummary,
  useMyNotes,
  useUpdateVideoSummary,
} from "@/hooks/use-course-learning";
import { useCourse, useCourses } from "@/hooks/use-courses";
import { formatRelativeDate } from "@/lib/format";

export default function MyNotesPage() {
  const { showToast } = useToast();
  const notesQuery = useMyNotes();
  const coursesQuery = useCourses();

  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("all");
  const [selectedVideoId, setSelectedVideoId] = useState<string>("");

  const [editing, setEditing] = useState(false);
  const [draftShort, setDraftShort] = useState("");
  const [draftNotes, setDraftNotes] = useState("");
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Create Note drawer state
  const [creating, setCreating] = useState(false);
  const [newCourseId, setNewCourseId] = useState("");
  const [newVideoId, setNewVideoId] = useState("");
  const [newShortSummary, setNewShortSummary] = useState("");
  const [newNotesBody, setNewNotesBody] = useState("");

  const courses = coursesQuery.data ?? [];
  const createCourseQuery = useCourse(newCourseId || courses[0]?.id || "");

  useEffect(() => {
    if (!newCourseId && courses.length > 0) {
      setNewCourseId(courses[0].id);
    }
  }, [courses, newCourseId]);

  useEffect(() => {
    const vids = createCourseQuery.data?.videos ?? [];
    if (vids.length > 0 && !vids.some((v) => v.id === newVideoId)) {
      setNewVideoId(vids[0].id);
    }
  }, [createCourseQuery.data, newVideoId]);

  const notes = notesQuery.data ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes.filter((n) => {
      if (courseFilter !== "all" && n.course_id !== courseFilter) return false;
      if (!q) return true;
      return (
        (n.video_title ?? "").toLowerCase().includes(q) ||
        (n.course_title ?? "").toLowerCase().includes(q) ||
        n.short_summary.toLowerCase().includes(q) ||
        n.structured_notes.toLowerCase().includes(q)
      );
    });
  }, [notes, courseFilter, search]);

  const activeNote =
    filtered.find((n) => n.video_id === selectedVideoId) ?? filtered[0] ?? null;

  const activeCourseId = activeNote?.course_id ?? "";
  const updateMutation = useUpdateVideoSummary(activeCourseId);
  const deleteMutation = useDeleteVideoSummary(activeCourseId);
  const createNoteMutation = useUpdateVideoSummary(newCourseId || courses[0]?.id || "");

  useEffect(() => {
    if (activeNote && !editing) {
      setDraftShort(activeNote.short_summary);
      setDraftNotes(activeNote.structured_notes);
    }
  }, [activeNote, editing]);

  async function handleSaveEdit() {
    if (!activeNote || !draftNotes.trim()) return;
    try {
      await updateMutation.mutateAsync({
        videoId: activeNote.video_id,
        short_summary: draftShort.trim() || undefined,
        structured_notes: draftNotes.trim(),
      });
      setEditing(false);
      showToast("Notes saved.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save notes.", "error");
    }
  }

  async function handleDeleteActive() {
    if (!activeNote) return;
    try {
      await deleteMutation.mutateAsync(activeNote.video_id);
      setConfirmDelete(false);
      setSelectedVideoId("");
      showToast("Note deleted.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not delete note.", "error");
    }
  }

  async function handleCreateNote(e: React.FormEvent) {
    e.preventDefault();
    if (!newVideoId || !newNotesBody.trim()) return;
    try {
      const saved = await createNoteMutation.mutateAsync({
        videoId: newVideoId,
        short_summary: newShortSummary.trim() || undefined,
        structured_notes: newNotesBody.trim(),
      });
      setCreating(false);
      setNewShortSummary("");
      setNewNotesBody("");
      setSelectedVideoId(saved.video_id);
      showToast("Note created and saved.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not create note.", "error");
    }
  }

  async function handleCopy() {
    if (!activeNote) return;
    try {
      await navigator.clipboard.writeText(
        `# ${activeNote.video_title ?? "Study Notes"}\n\n${activeNote.structured_notes}`,
      );
      setCopied(true);
      showToast("Notes copied.");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast("Clipboard unavailable.", "error");
    }
  }

  function handleExport() {
    if (!activeNote) return;
    const content = [
      `# ${activeNote.video_title ?? "Study Notes"}`,
      activeNote.course_title ? `Course: ${activeNote.course_title}` : "",
      "",
      "## Summary",
      activeNote.short_summary,
      "",
      activeNote.structured_notes,
    ].join("\n");
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(activeNote.video_title ?? "notes").replace(/[^a-z0-9-_]+/gi, "_")}.md`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Exported Markdown file.");
  }

  return (
    <RequireAuth>
      <AppShell
        title="My Notes"
        actions={
          courses.length > 0 && (
            <Button size="sm" onClick={() => setCreating((prev) => !prev)}>
              <Plus className="h-4 w-4" />
              {creating ? "Close Editor" : "New Note"}
            </Button>
          )
        }
      >
        <div className="space-y-5">
          {creating && (
            <Card className="border-primary/35">
              <CardHeader>
                <CardTitle className="text-base">Create Study Note</CardTitle>
                <CardDescription>
                  Attach Markdown notes to any imported course and video.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateNote} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground">Course</label>
                      <select
                        value={newCourseId}
                        onChange={(e) => setNewCourseId(e.target.value)}
                        className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm"
                      >
                        {courses.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground">Video</label>
                      <select
                        value={newVideoId}
                        onChange={(e) => setNewVideoId(e.target.value)}
                        className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm"
                      >
                        {(createCourseQuery.data?.videos ?? []).map((v) => (
                          <option key={v.id} value={v.id}>
                            #{v.position + 1} · {v.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <Input
                    value={newShortSummary}
                    onChange={(e) => setNewShortSummary(e.target.value)}
                    placeholder="Short headline or takeaway (optional)"
                  />
                  <Textarea
                    rows={6}
                    value={newNotesBody}
                    onChange={(e) => setNewNotesBody(e.target.value)}
                    placeholder={"## Key Concepts\n- Point 1\n- Point 2"}
                    required
                  />
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => setCreating(false)}>
                      Cancel
                    </Button>
                    <Button type="submit" size="sm" disabled={createNoteMutation.isPending}>
                      {createNoteMutation.isPending ? "Saving…" : "Save Note"}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* Filter Bar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notes, courses, concepts…"
                className="pl-9"
              />
            </div>
            <select
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              aria-label="Filter by course"
              className="h-9 rounded-md border border-border bg-card px-3 text-sm"
            >
              <option value="all">All courses ({notes.length})</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>

          {notesQuery.isLoading ? (
            <div className="grid gap-5 lg:grid-cols-12">
              <Skeleton className="h-80 lg:col-span-4" />
              <Skeleton className="h-80 lg:col-span-8" />
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No saved notes yet"
              description="Generate a summary on any video or click New Note to write your own Markdown study notes."
              action={
                courses.length > 0 ? (
                  <Button size="sm" onClick={() => setCreating(true)}>
                    <Plus className="h-4 w-4" />
                    Create Your First Note
                  </Button>
                ) : (
                  <Link href="/dashboard">
                    <Button size="sm">Import a Video First</Button>
                  </Link>
                )
              }
            />
          ) : (
            <div className="grid items-start gap-5 lg:grid-cols-12">
              {/* Left Note List */}
              <div className="space-y-2.5 lg:col-span-4">
                {filtered.map((note) => {
                  const selected = activeNote?.id === note.id;
                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => {
                        setSelectedVideoId(note.video_id);
                        setEditing(false);
                      }}
                      className={`w-full rounded-lg border p-3.5 text-left transition-colors ${
                        selected
                          ? "border-primary bg-accent/50 shadow-sm"
                          : "border-border bg-card hover:bg-muted/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge
                          variant={
                            note.generation_mode === "manual"
                              ? "primary"
                              : note.generation_mode === "demo"
                                ? "warning"
                                : "success"
                          }
                        >
                          {note.generation_mode === "manual"
                            ? "Manual"
                            : note.generation_mode === "demo"
                              ? "Demo"
                              : "AI"}
                        </Badge>
                        <span className="text-[11px] text-muted-foreground">
                          {formatRelativeDate(note.updated_at)}
                        </span>
                      </div>
                      <p className="mt-2 line-clamp-1 text-sm font-semibold">
                        {note.video_title ?? "Untitled Video"}
                      </p>
                      <p className="line-clamp-1 text-xs text-muted-foreground">
                        {note.course_title ?? "Course"}
                      </p>
                      <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground">
                        {note.short_summary}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Right Active Reader / Editor */}
              {activeNote && (
                <Card className="lg:col-span-8">
                  <CardHeader className="flex flex-col gap-3 border-b border-border sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-medium text-primary">
                        {activeNote.course_title ?? "Course Workspace"}
                      </p>
                      <CardTitle className="text-lg">
                        {activeNote.video_title ?? "Study Notes"}
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Updated {formatRelativeDate(activeNote.updated_at)}
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeNote.course_id && (
                        <Link
                          href={`/courses/${activeNote.course_id}/videos/${activeNote.video_id}`}
                        >
                          <Button variant="outline" size="sm">
                            <ExternalLink className="h-3.5 w-3.5" />
                            Video
                          </Button>
                        </Link>
                      )}
                      <Button variant="outline" size="sm" onClick={handleCopy}>
                        {copied ? (
                          <Check className="h-3.5 w-3.5 text-success" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        Copy
                      </Button>
                      <Button variant="outline" size="sm" onClick={handleExport}>
                        <Download className="h-3.5 w-3.5" />
                        .md
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setDraftShort(activeNote.short_summary);
                          setDraftNotes(activeNote.structured_notes);
                          setEditing((prev) => !prev);
                        }}
                      >
                        <PencilLine className="h-3.5 w-3.5" />
                        {editing ? "Cancel" : "Edit"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => setConfirmDelete(true)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4 pt-5">
                    {editing ? (
                      <div className="space-y-3">
                        <div>
                          <label className="text-xs font-medium text-muted-foreground">
                            Short Summary
                          </label>
                          <Input
                            value={draftShort}
                            onChange={(e) => setDraftShort(e.target.value)}
                            className="mt-1"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-medium text-muted-foreground">
                            Structured Study Notes (Markdown)
                          </label>
                          <Textarea
                            rows={14}
                            value={draftNotes}
                            onChange={(e) => setDraftNotes(e.target.value)}
                            className="mt-1 font-mono text-xs"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            onClick={handleSaveEdit}
                            disabled={updateMutation.isPending || !draftNotes.trim()}
                          >
                            {updateMutation.isPending ? "Saving…" : "Save Changes"}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="rounded-xl border border-[#FFD1A1] bg-[#FFF0DF] p-4 dark:border-orange/40 dark:bg-peach">
                          <p className="text-xs font-bold uppercase tracking-wide text-[#9A4E08] dark:text-[#FFBE7B]">
                            Summary Takeaway
                          </p>
                          <p className="mt-1.5 text-sm leading-relaxed text-foreground">
                            {activeNote.short_summary}
                          </p>
                        </div>
                        <SummaryMarkdown notes={activeNote.structured_notes} />
                      </>
                    )}
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          <ConfirmDialog
            open={confirmDelete}
            title="Delete this note?"
            description={`This removes the saved notes and summary for "${activeNote?.video_title ?? "this video"}".`}
            confirmLabel="Delete note"
            destructive
            pending={deleteMutation.isPending}
            onConfirm={handleDeleteActive}
            onCancel={() => setConfirmDelete(false)}
          />
        </div>
      </AppShell>
    </RequireAuth>
  );
}
