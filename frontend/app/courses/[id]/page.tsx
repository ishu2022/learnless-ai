"use client";

import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  Circle,
  ExternalLink,
  FileText,
  Layers,
  ListChecks,
  MessageSquareText,
  Pencil,
  PlayCircle,
  Plus,
  Sparkles,
  Trash2,
  Video as VideoIcon,
  X,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { AskAiTab } from "@/components/course/ask-ai-tab";
import { FlashcardsTab } from "@/components/course/flashcards-tab";
import { QuizzesTab } from "@/components/course/quizzes-tab";
import { CourseStatusBadge, VideoStatusBadge } from "@/components/course/status-badge";
import { SummariesTab } from "@/components/course/summaries-tab";
import { TranscriptsTab } from "@/components/course/transcripts-tab";
import { AppShell } from "@/components/layout/app-shell";
import { RequireAuth } from "@/components/require-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { CircularProgress, ProgressBar } from "@/components/ui/progress-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import {
  useAddVideoToCourse,
  useCourse,
  useDeleteCourse,
  useRenameCourse,
  useUpdateVideoProgress,
} from "@/hooks/use-courses";
import { formatDuration, formatRelativeDate } from "@/lib/format";

type CourseTabKey =
  | "overview"
  | "videos"
  | "transcripts"
  | "summaries"
  | "notes"
  | "flashcards"
  | "quizzes"
  | "chat"
  | "progress";

const TABS: {
  key: CourseTabKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { key: "overview", label: "Overview", icon: BookOpen },
  { key: "videos", label: "Videos", icon: VideoIcon },
  { key: "transcripts", label: "Transcripts", icon: FileText },
  { key: "summaries", label: "AI Summary", icon: Sparkles },
  { key: "notes", label: "Notes", icon: BookOpen },
  { key: "flashcards", label: "Flashcards", icon: Layers },
  { key: "quizzes", label: "Quiz", icon: ListChecks },
  { key: "chat", label: "Ask AI", icon: MessageSquareText },
  { key: "progress", label: "Progress", icon: BarChart3 },
];

export default function CourseWorkspacePage() {
  const params = useParams<{ id: string }>();
  const courseId = params.id;
  const router = useRouter();
  const { showToast } = useToast();

  const { data: course, isLoading, isError, error } = useCourse(courseId);
  const renameMutation = useRenameCourse(courseId);
  const deleteMutation = useDeleteCourse(courseId);
  const addVideoMutation = useAddVideoToCourse(courseId);
  const progressMutation = useUpdateVideoProgress(courseId);

  const [activeTab, setActiveTab] = useState<CourseTabKey>("overview");
  const [renaming, setRenaming] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [showAddVideo, setShowAddVideo] = useState(false);
  const [newVideoUrl, setNewVideoUrl] = useState("");
  const [newVideoTitle, setNewVideoTitle] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const requested = new URLSearchParams(window.location.search).get("tab") as CourseTabKey | null;
    if (requested && TABS.some((t) => t.key === requested)) {
      setActiveTab(requested);
    }
  }, [courseId]);

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = titleDraft.trim();
    if (!cleaned) return;
    try {
      await renameMutation.mutateAsync(cleaned);
      setRenaming(false);
      showToast("Course renamed.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not rename course.", "error");
    }
  }

  async function handleDelete() {
    try {
      await deleteMutation.mutateAsync();
      showToast("Course deleted.");
      router.replace("/courses");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not delete course.", "error");
    }
  }

  async function handleAddVideo(e: React.FormEvent) {
    e.preventDefault();
    const url = newVideoUrl.trim();
    if (!url) return;
    try {
      const added = await addVideoMutation.mutateAsync({
        videoUrl: url,
        title: newVideoTitle.trim() || undefined,
      });
      setNewVideoUrl("");
      setNewVideoTitle("");
      setShowAddVideo(false);
      showToast(`Added "${added.title}" to this course.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not add video.", "error");
    }
  }

  async function handleToggleVideo(videoId: string, currentCompleted: boolean) {
    try {
      await progressMutation.mutateAsync({ videoId, isCompleted: !currentCompleted });
      showToast(!currentCompleted ? "Video marked completed." : "Marked incomplete.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not update video progress.", "error");
    }
  }

  const continueVideo =
    course?.videos.find((v) => !v.is_completed) ?? course?.videos[0] ?? null;

  return (
    <RequireAuth>
      <AppShell
        title={course?.title ?? "Course Workspace"}
        breadcrumbs={[
          { label: "Courses", href: "/courses" },
          { label: course?.title ?? "Workspace" },
        ]}
        actions={
          course && (
            <div className="flex flex-wrap items-center gap-2">
              {continueVideo && (
                <Link href={`/courses/${course.id}/videos/${continueVideo.id}`}>
                  <Button size="sm">
                    <PlayCircle className="h-4 w-4" />
                    Continue Learning
                  </Button>
                </Link>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowAddVideo((prev) => !prev)}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Video
              </Button>
            </div>
          )
        }
      >
        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-72 w-full" />
          </div>
        ) : isError || !course ? (
          <Card>
            <CardContent className="space-y-4 p-8 text-center">
              <p className="text-base font-semibold">
                {error instanceof Error ? error.message : "Course not found."}
              </p>
              <Link href="/courses">
                <Button variant="outline">
                  <ArrowLeft className="h-4 w-4" />
                  Back to My Courses
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            {/* Course Header Banner */}
            <Card>
              <CardContent className="flex flex-col gap-5 p-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center">
                  {course.thumbnail_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={course.thumbnail_url}
                      alt={course.title}
                      className="aspect-video w-full rounded-lg object-cover sm:w-44 shrink-0"
                    />
                  )}
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <CourseStatusBadge status={course.status} />
                      <span className="text-xs text-muted-foreground">
                        {course.total_videos} video{course.total_videos === 1 ? "" : "s"} ·{" "}
                        {course.ready_transcripts} transcripts · {course.summarized_videos} summaries
                      </span>
                    </div>

                    {renaming ? (
                      <form onSubmit={handleRename} className="flex flex-wrap items-center gap-2">
                        <Input
                          value={titleDraft}
                          onChange={(e) => setTitleDraft(e.target.value)}
                          maxLength={255}
                          className="h-9 max-w-md"
                          autoFocus
                        />
                        <Button type="submit" size="sm" disabled={renameMutation.isPending}>
                          <Check className="h-3.5 w-3.5" />
                          Save
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setRenaming(false)}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </form>
                    ) : (
                      <h2 className="text-xl font-bold tracking-tight">{course.title}</h2>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span>Last studied: {formatRelativeDate(course.last_studied_at)}</span>
                      <a
                        href={course.playlist_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                      >
                        Open on YouTube
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center justify-between gap-4 border-t border-border pt-4 lg:border-t-0 lg:pt-0">
                  <div className="flex items-center gap-3">
                    <CircularProgress value={course.completion_percentage} size={56} />
                    <div className="text-xs">
                      <p className="font-semibold">
                        {course.completed_videos}/{course.total_videos} done
                      </p>
                      <p className="text-muted-foreground">Course progress</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setTitleDraft(course.title);
                        setRenaming(true);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Rename
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-destructive hover:bg-destructive/10"
                      onClick={() => setConfirmDelete(true)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Optional Add Video Inline Drawer */}
            {showAddVideo && (
              <Card className="border-primary/30">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">Add Another YouTube Video to This Course</CardTitle>
                  <CardDescription className="text-xs">
                    Append a standalone lecture URL to this course workspace.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleAddVideo} className="flex flex-col gap-3 sm:flex-row">
                    <Input
                      value={newVideoUrl}
                      onChange={(e) => setNewVideoUrl(e.target.value)}
                      placeholder="https://www.youtube.com/watch?v=..."
                      required
                      className="flex-1"
                    />
                    <Input
                      value={newVideoTitle}
                      onChange={(e) => setNewVideoTitle(e.target.value)}
                      placeholder="Optional custom title"
                      className="sm:w-56"
                    />
                    <Button type="submit" disabled={addVideoMutation.isPending}>
                      {addVideoMutation.isPending ? "Adding…" : "Add Video"}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            )}

            {/* Navigation Tabs */}
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-card p-1.5 shadow-sm">
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? "bg-[#2463A6] text-white shadow-sm dark:bg-primary dark:text-primary-foreground"
                        : "text-brand-deep/75 hover:bg-[#EAF3FF] hover:text-[#174A83] dark:text-muted-foreground dark:hover:bg-muted"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Tab Contents */}
            {(activeTab === "overview" || activeTab === "videos") && (
              <div className="space-y-4">
                {activeTab === "overview" && (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-xs text-muted-foreground">Transcripts Ready</p>
                        <p className="mt-1 text-xl font-bold">
                          {course.ready_transcripts}/{course.total_videos}
                        </p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-xs text-muted-foreground">AI Summaries &amp; Notes</p>
                        <p className="mt-1 text-xl font-bold">
                          {course.summarized_videos}/{course.total_videos}
                        </p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-xs text-muted-foreground">Videos Completed</p>
                        <p className="mt-1 text-xl font-bold">
                          {course.completed_videos}/{course.total_videos}
                        </p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4 flex flex-col justify-between gap-2">
                        <p className="text-xs text-muted-foreground">Quick Study Actions</p>
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setActiveTab("transcripts")}
                          >
                            Transcripts
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setActiveTab("chat")}
                          >
                            Ask AI
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                )}

                <Card>
                  <CardHeader>
                    <CardTitle>Course Videos ({course.videos.length})</CardTitle>
                    <CardDescription>
                      Open any lecture&apos;s dedicated workspace for embedded video playback,
                      summary, notes, flashcards, quiz, and timestamped AI chat.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2.5">
                    {course.videos.map((video) => (
                      <div
                        key={video.id}
                        className="flex flex-col gap-3 rounded-lg border border-border bg-background p-3 transition-colors hover:border-primary/40 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <button
                            type="button"
                            onClick={() => handleToggleVideo(video.id, video.is_completed)}
                            disabled={progressMutation.isPending}
                            aria-label={
                              video.is_completed ? "Mark incomplete" : "Mark video completed"
                            }
                            className="shrink-0 text-muted-foreground hover:text-primary"
                          >
                            {video.is_completed ? (
                              <CheckCircle2 className="h-5 w-5 text-success" />
                            ) : (
                              <Circle className="h-5 w-5" />
                            )}
                          </button>

                          {video.thumbnail_url && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={video.thumbnail_url}
                              alt={video.title}
                              className="h-14 w-24 shrink-0 rounded object-cover"
                            />
                          )}

                          <div className="min-w-0 space-y-1">
                            <Link
                              href={`/courses/${course.id}/videos/${video.id}`}
                              className="block truncate text-sm font-semibold hover:text-primary"
                            >
                              {video.position + 1}. {video.title}
                            </Link>
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <VideoStatusBadge status={video.status} />
                              {video.has_summary && <Badge variant="primary">Summary Ready</Badge>}
                              <span className="text-muted-foreground">
                                {formatDuration(video.duration_seconds)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <Link href={`/courses/${course.id}/videos/${video.id}`}>
                            <Button size="sm" variant="outline">
                              <PlayCircle className="h-3.5 w-3.5" />
                              Open Workspace
                            </Button>
                          </Link>
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>
            )}

            {activeTab === "transcripts" && <TranscriptsTab course={course} />}

            {activeTab === "summaries" && (
              <SummariesTab
                course={course}
                onGoToTranscripts={() => setActiveTab("transcripts")}
              />
            )}

            {activeTab === "notes" && (
              <SummariesTab
                course={course}
                notesOnly
                onGoToTranscripts={() => setActiveTab("transcripts")}
              />
            )}

            {activeTab === "flashcards" && (
              <FlashcardsTab
                course={course}
                onGoToTranscripts={() => setActiveTab("transcripts")}
              />
            )}

            {activeTab === "quizzes" && (
              <QuizzesTab
                course={course}
                onGoToTranscripts={() => setActiveTab("transcripts")}
              />
            )}

            {activeTab === "chat" && (
              <AskAiTab
                course={course}
                onGoToTranscripts={() => setActiveTab("transcripts")}
              />
            )}

            {activeTab === "progress" && (
              <Card>
                <CardHeader>
                  <CardTitle>Course Completion Breakdown</CardTitle>
                  <CardDescription>
                    Toggle completion status per lecture. Updates sync to your Dashboard and
                    Progress Analytics immediately.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-medium">
                      <span>
                        {course.completed_videos} of {course.total_videos} videos completed
                      </span>
                      <span>{Math.round(course.completion_percentage)}%</span>
                    </div>
                    <ProgressBar value={course.completion_percentage} />
                  </div>
                  <div className="divide-y divide-border rounded-lg border border-border">
                    {course.videos.map((v) => (
                      <div
                        key={v.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => handleToggleVideo(v.id, v.is_completed)}
                            disabled={progressMutation.isPending}
                            className="shrink-0"
                          >
                            {v.is_completed ? (
                              <CheckCircle2 className="h-4 w-4 text-success" />
                            ) : (
                              <Circle className="h-4 w-4 text-muted-foreground" />
                            )}
                          </button>
                          <Link
                            href={`/courses/${course.id}/videos/${v.id}`}
                            className="truncate hover:text-primary"
                          >
                            {v.position + 1}. {v.title}
                          </Link>
                        </div>
                        <Badge variant={v.is_completed ? "success" : "muted"}>
                          {v.is_completed ? "Completed" : "Remaining"}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            <ConfirmDialog
              open={confirmDelete}
              title="Delete course?"
              description={`This permanently removes "${course.title}" and all its videos, transcripts, summaries, notes, flashcards, quizzes, and chat messages.`}
              confirmLabel="Delete course"
              destructive
              pending={deleteMutation.isPending}
              onConfirm={handleDelete}
              onCancel={() => setConfirmDelete(false)}
            />
          </div>
        )}
      </AppShell>
    </RequireAuth>
  );
}
