"use client";

import {
  ArrowRight,
  Check,
  Grid2X2,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
  Youtube,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { AddImportCard } from "@/components/add-import-card";
import { CourseStatusBadge } from "@/components/course/status-badge";
import { AppShell } from "@/components/layout/app-shell";
import { RequireAuth } from "@/components/require-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useCourses, useDeleteCourse, useRenameCourse } from "@/hooks/use-courses";
import { formatRelativeDate } from "@/lib/format";
import type { Course } from "@/types/course";

type SortMode = "newest" | "studied" | "progress" | "title";

function CourseCardActions({ course }: { course: Course }) {
  const { showToast } = useToast();
  const renameMutation = useRenameCourse(course.id);
  const deleteMutation = useDeleteCourse(course.id);

  const [renaming, setRenaming] = useState(false);
  const [titleDraft, setTitleDraft] = useState(course.title);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = titleDraft.trim();
    if (!cleaned) return;
    try {
      await renameMutation.mutateAsync(cleaned);
      showToast("Course renamed.");
      setRenaming(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not rename course.", "error");
    }
  }

  async function handleDelete() {
    try {
      await deleteMutation.mutateAsync();
      showToast(`Deleted "${course.title}".`);
      setConfirmDelete(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not delete course.", "error");
    }
  }

  return (
    <>
      {renaming ? (
        <form onSubmit={handleRename} className="mt-2 flex items-center gap-1.5">
          <Input
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            maxLength={255}
            className="h-8 text-xs"
            autoFocus
          />
          <Button type="submit" size="sm" className="h-8 px-2" disabled={renameMutation.isPending}>
            <Check className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 px-2"
            onClick={() => {
              setRenaming(false);
              setTitleDraft(course.title);
            }}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </form>
      ) : (
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 px-2 text-xs text-muted-foreground"
            onClick={() => {
              setTitleDraft(course.title);
              setRenaming(true);
            }}
            aria-label={`Rename ${course.title}`}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 px-2 text-xs text-muted-foreground hover:text-destructive"
            onClick={() => setConfirmDelete(true)}
            aria-label={`Delete ${course.title}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        title="Delete course?"
        description={`This permanently removes "${course.title}" and all its videos, transcripts, summaries, notes, flashcards, quizzes, and chat history.`}
        confirmLabel="Delete course"
        destructive
        pending={deleteMutation.isPending}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}

export default function CoursesPage() {
  const coursesQuery = useCourses();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortMode>("newest");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [showImport, setShowImport] = useState(false);

  const filtered = useMemo(() => {
    const rows = [...(coursesQuery.data ?? [])];
    const q = search.trim().toLowerCase();
    const matched = q ? rows.filter((c) => c.title.toLowerCase().includes(q)) : rows;

    matched.sort((a, b) => {
      if (sort === "title") return a.title.localeCompare(b.title);
      if (sort === "progress") return b.completion_percentage - a.completion_percentage;
      if (sort === "studied") {
        const at = a.last_studied_at ? new Date(a.last_studied_at).getTime() : 0;
        const bt = b.last_studied_at ? new Date(b.last_studied_at).getTime() : 0;
        return bt - at;
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
    return matched;
  }, [coursesQuery.data, search, sort]);

  return (
    <RequireAuth>
      <AppShell
        title="My Courses"
        actions={
          <Button size="sm" onClick={() => setShowImport((prev) => !prev)}>
            <Plus className="h-4 w-4" />
            {showImport ? "Hide Import" : "Add Video / Playlist"}
          </Button>
        }
      >
        <div className="space-y-6">
          {showImport && <AddImportCard onImported={() => setShowImport(false)} />}

          {/* Toolbar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search courses or single videos…"
                className="pl-9"
              />
            </div>
            <div className="flex items-center gap-2">
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as SortMode)}
                aria-label="Sort courses"
                className="h-9 rounded-md border border-border bg-card px-3 text-sm text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
              >
                <option value="newest">Newest added</option>
                <option value="studied">Recently studied</option>
                <option value="progress">Highest completion</option>
                <option value="title">Title (A-Z)</option>
              </select>

              <div className="inline-flex rounded-md border border-border bg-card p-0.5">
                <button
                  type="button"
                  onClick={() => setView("grid")}
                  aria-label="Grid view"
                  className={`rounded-sm p-1.5 ${
                    view === "grid" ? "bg-muted text-foreground" : "text-muted-foreground"
                  }`}
                >
                  <Grid2X2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setView("list")}
                  aria-label="List view"
                  className={`rounded-sm p-1.5 ${
                    view === "list" ? "bg-muted text-foreground" : "text-muted-foreground"
                  }`}
                >
                  <List className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {coursesQuery.isError && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
            >
              {coursesQuery.error instanceof Error
                ? coursesQuery.error.message
                : "Failed to load courses."}
            </div>
          )}

          {coursesQuery.isLoading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-64 w-full" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Youtube}
              title={search ? "No matching courses" : "No courses or videos yet"}
              description={
                search
                  ? "Try clearing your search query."
                  : "Import a single YouTube lecture or a full playlist to begin learning."
              }
              action={
                !showImport && !search ? (
                  <Button size="sm" onClick={() => setShowImport(true)}>
                    <Plus className="h-4 w-4" />
                    Import Video or Playlist
                  </Button>
                ) : undefined
              }
            />
          ) : view === "grid" ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((course) => (
                <Card key={course.id} className="flex flex-col overflow-hidden">
                  <Link href={`/courses/${course.id}`} className="block bg-muted">
                    {course.thumbnail_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={course.thumbnail_url}
                        alt={course.title}
                        className="aspect-video w-full object-cover"
                      />
                    ) : (
                      <div className="flex aspect-video w-full items-center justify-center text-muted-foreground">
                        <Youtube className="h-8 w-8" />
                      </div>
                    )}
                  </Link>
                  <CardContent className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <CourseStatusBadge status={course.status} />
                        <span className="text-xs text-muted-foreground">
                          {course.total_videos} video{course.total_videos === 1 ? "" : "s"}
                        </span>
                      </div>
                      <Link
                        href={`/courses/${course.id}`}
                        className="mt-2 block line-clamp-2 text-base font-semibold hover:text-primary"
                      >
                        {course.title}
                      </Link>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {course.ready_transcripts} transcripts · {course.summarized_videos} summaries
                      </p>
                    </div>

                    <div className="mt-4 space-y-3">
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>
                            {course.completed_videos}/{course.total_videos} completed
                          </span>
                          <span>{Math.round(course.completion_percentage)}%</span>
                        </div>
                        <ProgressBar value={course.completion_percentage} className="h-1.5" />
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5">
                        <CourseCardActions course={course} />
                        <Link href={`/courses/${course.id}`}>
                          <Button size="sm" variant="outline">
                            Open
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((course) => (
                <Card key={course.id}>
                  <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-4">
                      {course.thumbnail_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={course.thumbnail_url}
                          alt={course.title}
                          className="h-16 w-28 shrink-0 rounded-md object-cover"
                        />
                      ) : (
                        <div className="flex h-16 w-28 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                          <Youtube className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <CourseStatusBadge status={course.status} />
                          <span className="text-xs text-muted-foreground">
                            {course.total_videos} video{course.total_videos === 1 ? "" : "s"} ·{" "}
                            {course.summarized_videos} summaries · Studied{" "}
                            {formatRelativeDate(course.last_studied_at)}
                          </span>
                        </div>
                        <Link
                          href={`/courses/${course.id}`}
                          className="block truncate text-base font-semibold hover:text-primary"
                        >
                          {course.title}
                        </Link>
                        <div className="flex items-center gap-3">
                          <ProgressBar
                            value={course.completion_percentage}
                            className="h-1.5 max-w-44"
                          />
                          <span className="text-xs text-muted-foreground">
                            {Math.round(course.completion_percentage)}%
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <CourseCardActions course={course} />
                      <Link href={`/courses/${course.id}`}>
                        <Button size="sm">
                          Open Workspace
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </AppShell>
    </RequireAuth>
  );
}
