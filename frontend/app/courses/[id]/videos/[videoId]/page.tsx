"use client";

import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  ExternalLink,
  FileText,
  Layers,
  ListChecks,
  MessageSquareText,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { AskAiTab } from "@/components/course/ask-ai-tab";
import { FlashcardsTab } from "@/components/course/flashcards-tab";
import { QuizzesTab } from "@/components/course/quizzes-tab";
import { VideoStatusBadge } from "@/components/course/status-badge";
import { SummariesTab } from "@/components/course/summaries-tab";
import { TranscriptsTab } from "@/components/course/transcripts-tab";
import { AppShell } from "@/components/layout/app-shell";
import { RequireAuth } from "@/components/require-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import {
  useCourseSummaries,
  useFlashcards,
  useGenerateVideoSummary,
  useQuizzesOverview,
  useRetryTranscript,
} from "@/hooks/use-course-learning";
import { useCourse, useUpdateVideoProgress } from "@/hooks/use-courses";
import { formatDuration } from "@/lib/format";

type VideoTabKey =
  | "overview"
  | "transcript"
  | "summary"
  | "notes"
  | "flashcards"
  | "quizzes"
  | "chat";

const VIDEO_TABS: {
  key: VideoTabKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { key: "overview", label: "Overview", icon: BookOpen },
  { key: "transcript", label: "Transcript", icon: FileText },
  { key: "summary", label: "Summary", icon: Sparkles },
  { key: "notes", label: "Study Notes", icon: BookOpen },
  { key: "flashcards", label: "Flashcards", icon: Layers },
  { key: "quizzes", label: "Quizzes", icon: ListChecks },
  { key: "chat", label: "Ask AI", icon: MessageSquareText },
];

export default function VideoWorkspacePage() {
  const params = useParams<{ id: string; videoId: string }>();
  const courseId = params.id;
  const videoId = params.videoId;
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<VideoTabKey>("overview");
  const [seekSeconds, setSeekSeconds] = useState<number>(0);
  const [playerNonce, setPlayerNonce] = useState<number>(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const qs = new URLSearchParams(window.location.search);
    const requested = qs.get("tab") as VideoTabKey | null;
    if (requested && VIDEO_TABS.some((t) => t.key === requested)) {
      setActiveTab(requested);
    }
    const rawT = Number(qs.get("t"));
    if (Number.isFinite(rawT) && rawT > 0) {
      setSeekSeconds(Math.floor(rawT));
      setPlayerNonce((n) => n + 1);
    }
  }, [videoId]);

  const courseQuery = useCourse(courseId);
  const summariesQuery = useCourseSummaries(courseId);
  const flashcardsQuery = useFlashcards(courseId);
  const quizzesQuery = useQuizzesOverview(courseId);

  const progressMutation = useUpdateVideoProgress(courseId);
  const retryTranscriptMutation = useRetryTranscript(courseId);
  const generateSummaryMutation = useGenerateVideoSummary(courseId);

  const course = courseQuery.data;
  const video = course?.videos.find((v) => v.id === videoId) ?? null;
  const videoIndex = course?.videos.findIndex((v) => v.id === videoId) ?? -1;
  const prevVideo = videoIndex > 0 && course ? course.videos[videoIndex - 1] : null;
  const nextVideo =
    videoIndex >= 0 && course && videoIndex < course.videos.length - 1
      ? course.videos[videoIndex + 1]
      : null;

  const videoSummary = summariesQuery.data?.find((s) => s.video_id === videoId) ?? null;
  const videoFlashcardsCount =
    flashcardsQuery.data?.filter((f) => f.video_id === videoId || f.video_id === null).length ?? 0;
  const quizzesCount = quizzesQuery.data?.quizzes.length ?? 0;

  function jumpToTimestamp(seconds: number) {
    setSeekSeconds(Math.max(0, Math.floor(seconds)));
    setPlayerNonce((n) => n + 1);
  }

  async function handleToggleComplete() {
    if (!video) return;
    try {
      const updated = await progressMutation.mutateAsync({
        videoId: video.id,
        isCompleted: !video.is_completed,
      });
      showToast(updated.is_completed ? "Video marked as completed." : "Marked as incomplete.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not update video progress.", "error");
    }
  }

  async function handleQuickTranscript() {
    if (!video) return;
    try {
      const res = await retryTranscriptMutation.mutateAsync(video.id);
      if (res.video.has_transcript) {
        showToast("Transcript extracted and saved.");
      } else {
        showToast(res.video.transcript_error ?? "Transcript status updated.", "error");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Transcript extraction failed.", "error");
    }
  }

  async function handleQuickSummary() {
    if (!video) return;
    try {
      await generateSummaryMutation.mutateAsync({ videoId: video.id });
      showToast("AI summary and study notes generated.");
      setActiveTab("summary");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not generate summary.", "error");
    }
  }

  return (
    <RequireAuth>
      <AppShell
        title={video?.title ?? "Video Workspace"}
        breadcrumbs={[
          { label: "Courses", href: "/courses" },
          { label: course?.title ?? "Course", href: `/courses/${courseId}` },
          { label: video ? `Video ${video.position + 1}` : "Lecture" },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {prevVideo && (
              <Link href={`/courses/${courseId}/videos/${prevVideo.id}`}>
                <Button variant="outline" size="sm">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Prev
                </Button>
              </Link>
            )}
            {nextVideo && (
              <Link href={`/courses/${courseId}/videos/${nextVideo.id}`}>
                <Button variant="outline" size="sm">
                  Next
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            )}
            {video && (
              <Button
                variant={video.is_completed ? "secondary" : "primary"}
                size="sm"
                onClick={handleToggleComplete}
                disabled={progressMutation.isPending}
              >
                {video.is_completed ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-success" />
                    Completed
                  </>
                ) : (
                  <>
                    <Circle className="h-4 w-4" />
                    Mark Completed
                  </>
                )}
              </Button>
            )}
          </div>
        }
      >
        {courseQuery.isLoading ? (
          <div className="grid gap-6 lg:grid-cols-12">
            <Skeleton className="h-96 lg:col-span-5" />
            <Skeleton className="h-96 lg:col-span-7" />
          </div>
        ) : courseQuery.isError || !course || !video ? (
          <Card>
            <CardContent className="space-y-4 p-8 text-center">
              <p className="text-base font-semibold">Video not found in this course.</p>
              <Link href={`/courses/${courseId}`}>
                <Button variant="outline">Back to Course</Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-12">
            {/* Left Column: Embedded Video + Pipeline Status */}
            <div className="space-y-5 lg:sticky lg:top-20 lg:col-span-5">
              <Card className="overflow-hidden border-[#C5DEFC]">
                <div className="aspect-video w-full bg-[#174A83]">
                  <iframe
                    key={`${video.youtube_video_id}-${playerNonce}`}
                    src={`https://www.youtube.com/embed/${video.youtube_video_id}?start=${seekSeconds}&autoplay=${seekSeconds > 0 ? 1 : 0}&rel=0`}
                    title={video.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="h-full w-full border-0"
                  />
                </div>
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <VideoStatusBadge status={video.status} />
                    <span className="text-xs text-muted-foreground">
                      Duration: {formatDuration(video.duration_seconds)}
                    </span>
                  </div>
                  <h2 className="text-base font-semibold leading-snug">{video.title}</h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>
                      Lecture {video.position + 1} of {course.total_videos}
                    </span>
                    <span>·</span>
                    <a
                      href={`https://www.youtube.com/watch?v=${video.youtube_video_id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      Watch on YouTube
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </CardContent>
              </Card>

              {/* 5-Stage Processing Status */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">Learning Pipeline Status</CardTitle>
                  <CardDescription className="text-xs">
                    Live backend state for this video. Click timestamps in Transcript or Ask AI to
                    seek.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  {/* Stage 1 */}
                  <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                    <span>1. Video Imported</span>
                    <Badge variant="success">Done</Badge>
                  </div>

                  {/* Stage 2 */}
                  <div className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2">
                    <span>2. Transcript Extracted</span>
                    <div className="flex items-center gap-2">
                      <VideoStatusBadge status={video.status} />
                      {!video.has_transcript && video.can_retry && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-6 px-2 text-[11px]"
                          onClick={handleQuickTranscript}
                          disabled={retryTranscriptMutation.isPending}
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${retryTranscriptMutation.isPending ? "animate-spin" : ""}`}
                          />
                          Extract
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Stage 3 */}
                  <div className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2">
                    <span>3. AI Summary &amp; Notes</span>
                    {video.has_summary ? (
                      <Badge variant="success">Ready</Badge>
                    ) : video.has_transcript ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-6 px-2 text-[11px]"
                        onClick={handleQuickSummary}
                        disabled={generateSummaryMutation.isPending}
                      >
                        <Sparkles className="h-3 w-3" />
                        {generateSummaryMutation.isPending ? "Generating…" : "Generate"}
                      </Button>
                    ) : (
                      <Badge variant="muted">Needs transcript</Badge>
                    )}
                  </div>

                  {/* Stage 4 */}
                  <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                    <span>4. Study Materials (Cards &amp; Quiz)</span>
                    {videoFlashcardsCount > 0 || quizzesCount > 0 ? (
                      <Badge variant="success">
                        {videoFlashcardsCount} cards · {quizzesCount} quizzes
                      </Badge>
                    ) : (
                      <Badge variant="muted">Optional · Generate in tabs</Badge>
                    )}
                  </div>

                  {/* Stage 5 */}
                  <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                    <span>5. AI Chat Grounding</span>
                    {video.has_transcript ? (
                      <Badge variant="success">Ready</Badge>
                    ) : (
                      <Badge variant="muted">Needs transcript</Badge>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Right Column: Tabs Workspace */}
            <div className="space-y-4 lg:col-span-7">
              <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-card p-1.5 shadow-sm">
                {VIDEO_TABS.map((tab) => {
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

              {activeTab === "overview" && (
                <div className="space-y-4">
                  <Card>
                    <CardHeader>
                      <CardTitle>Lecture Overview</CardTitle>
                      <CardDescription>
                        Follow the workflow below or open any tab to study this lecture.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {!video.has_transcript && (
                        <div className="rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm">
                          <p className="font-medium text-foreground">Transcript required next</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {video.transcript_error ??
                              "Extract captions or paste a manual transcript in the Transcript tab to unlock summaries, flashcards, quizzes, and grounded AI Q&A."}
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {video.can_retry && (
                              <Button
                                size="sm"
                                onClick={handleQuickTranscript}
                                disabled={retryTranscriptMutation.isPending}
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                {retryTranscriptMutation.isPending
                                  ? "Extracting…"
                                  : "Extract Transcript"}
                              </Button>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setActiveTab("transcript")}
                            >
                              Open Transcript / Manual Paste
                            </Button>
                          </div>
                        </div>
                      )}

                      {video.has_transcript && !videoSummary && (
                        <div className="rounded-lg border border-primary/25 bg-accent/50 p-4 text-sm">
                          <p className="font-medium">Transcript is ready for AI synthesis</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Generate an executive summary, key concepts, and structured Markdown
                            notes in one click.
                          </p>
                          <Button
                            size="sm"
                            className="mt-3"
                            onClick={handleQuickSummary}
                            disabled={generateSummaryMutation.isPending}
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            {generateSummaryMutation.isPending
                              ? "Generating Summary…"
                              : "Generate Summary & Notes"}
                          </Button>
                        </div>
                      )}

                      {videoSummary && (
                        <div className="space-y-3 rounded-lg border border-border bg-muted/25 p-4">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold uppercase tracking-wide text-primary">
                              Quick Summary
                            </span>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setActiveTab("summary")}
                            >
                              Full Summary
                            </Button>
                          </div>
                          <p className="text-sm leading-relaxed">{videoSummary.short_summary}</p>
                          {videoSummary.key_points.length > 0 && (
                            <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                              {videoSummary.key_points.slice(0, 4).map((pt, idx) => (
                                <li key={idx}>{pt}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}

                      <div className="grid gap-2 sm:grid-cols-3">
                        <Button
                          variant="outline"
                          className="justify-start"
                          onClick={() => setActiveTab("flashcards")}
                        >
                          <Layers className="h-4 w-4 text-primary" />
                          Study Flashcards
                        </Button>
                        <Button
                          variant="outline"
                          className="justify-start"
                          onClick={() => setActiveTab("quizzes")}
                        >
                          <ListChecks className="h-4 w-4 text-primary" />
                          Take Practice Quiz
                        </Button>
                        <Button
                          variant="outline"
                          className="justify-start"
                          onClick={() => setActiveTab("chat")}
                        >
                          <MessageSquareText className="h-4 w-4 text-primary" />
                          Ask AI Tutor
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              )}

              {activeTab === "transcript" && (
                <TranscriptsTab
                  course={course}
                  focusVideoId={video.id}
                  onSeekTimestamp={jumpToTimestamp}
                />
              )}

              {activeTab === "summary" && (
                <SummariesTab
                  course={course}
                  focusVideoId={video.id}
                  onGoToTranscripts={() => setActiveTab("transcript")}
                />
              )}

              {activeTab === "notes" && (
                <SummariesTab
                  course={course}
                  focusVideoId={video.id}
                  notesOnly
                  onGoToTranscripts={() => setActiveTab("transcript")}
                />
              )}

              {activeTab === "flashcards" && (
                <FlashcardsTab
                  course={course}
                  defaultVideoId={video.id}
                  onGoToTranscripts={() => setActiveTab("transcript")}
                />
              )}

              {activeTab === "quizzes" && (
                <QuizzesTab
                  course={course}
                  defaultVideoId={video.id}
                  onGoToTranscripts={() => setActiveTab("transcript")}
                />
              )}

              {activeTab === "chat" && (
                <AskAiTab
                  course={course}
                  focusVideoId={video.id}
                  onSeekTimestamp={(sec) => jumpToTimestamp(sec)}
                  onGoToTranscripts={() => setActiveTab("transcript")}
                />
              )}
            </div>
          </div>
        )}
      </AppShell>
    </RequireAuth>
  );
}
