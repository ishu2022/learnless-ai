"use client";

import {
  Activity,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  Flame,
  PlayCircle,
  Sparkles,
  Youtube,
} from "lucide-react";
import Link from "next/link";

import { AddImportCard } from "@/components/add-import-card";
import { useAuth } from "@/components/auth-provider";
import { CourseStatusBadge } from "@/components/course/status-badge";
import { AppShell } from "@/components/layout/app-shell";
import { RequireAuth } from "@/components/require-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnalyticsOverview } from "@/hooks/use-course-learning";
import { useCourses } from "@/hooks/use-courses";
import { formatMinutesSaved, formatRelativeDate } from "@/lib/format";

export default function DashboardPage() {
  const { user } = useAuth();
  const coursesQuery = useCourses();
  const analyticsQuery = useAnalyticsOverview();

  const courses = coursesQuery.data ?? [];
  const analytics = analyticsQuery.data;

  const totalCoursesCount = analytics?.total_courses ?? courses.length;
  const totalVideosCount =
    analytics?.total_videos ?? courses.reduce((acc, c) => acc + c.total_videos, 0);
  const completedVideosCount =
    analytics?.completed_videos ?? courses.reduce((acc, c) => acc + c.completed_videos, 0);
  const overallMasteryPct =
    analytics?.overall_completion_percentage ??
    (totalVideosCount > 0 ? Math.round((completedVideosCount / totalVideosCount) * 100) : 0);
  const summarizedCount =
    analytics?.videos_summarized ?? courses.reduce((acc, c) => acc + c.summarized_videos, 0);
  const transcriptsCount =
    analytics?.videos_with_transcripts ?? courses.reduce((acc, c) => acc + c.ready_transcripts, 0);

  // Pick a real course to continue studying (prefer incomplete courses ordered by activity).
  const continueCourse =
    analytics?.course_progress.find((c) => c.completion_percentage < 100) ??
    analytics?.course_progress[0] ??
    null;

  return (
    <RequireAuth>
      <AppShell
        title="Dashboard"
        actions={
          <div className="flex items-center gap-2">
            <Link href="/analytics">
              <Button variant="outline" size="sm">
                Analytics
              </Button>
            </Link>
            <Link href="/courses">
              <Button size="sm">
                All Courses
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        }
      >
        <div className="space-y-6">
          {/* Welcome Header */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-2xl font-bold tracking-tight">
                Welcome back{user?.full_name ? `, ${user.full_name.split(" ")[0]}` : ""}
              </h2>
              <p className="text-sm text-muted-foreground">
                Paste a YouTube video or playlist to extract transcripts, build notes, and master
                concepts faster.
              </p>
            </div>
            {analytics && analytics.learning_streak_days > 0 && (
              <Badge variant="primary" className="w-fit px-3 py-1">
                <Flame className="h-3.5 w-3.5" />
                {analytics.learning_streak_days}-day study streak
              </Badge>
            )}
          </div>

          {/* Error Banner if API calls fail */}
          {(analyticsQuery.isError || coursesQuery.isError) && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
            >
              {(analyticsQuery.error instanceof Error ? analyticsQuery.error.message : null) ??
                (coursesQuery.error instanceof Error ? coursesQuery.error.message : null) ??
                "Could not load dashboard metrics from the backend."}
            </div>
          )}

          {/* Real KPI Metrics */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {analyticsQuery.isLoading && coursesQuery.isLoading ? (
              Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 w-full" />)
            ) : (
              <>
                <Card className="bg-white dark:bg-card">
                  <CardContent className="flex items-center justify-between p-5">
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground">Total Courses</p>
                      <p className="mt-1 text-2xl font-bold text-brand-deep">{totalCoursesCount}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {totalVideosCount} total videos
                      </p>
                    </div>
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EAF3FF] text-[#2463A6] dark:bg-accent dark:text-accent-foreground">
                      <BookOpen className="h-5 w-5" />
                    </div>
                  </CardContent>
                </Card>

                <Card className="bg-white dark:bg-card">
                  <CardContent className="flex items-center justify-between p-5">
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground">Videos Completed</p>
                      <p className="mt-1 text-2xl font-bold text-brand-deep">
                        {completedVideosCount}
                        <span className="text-sm font-normal text-muted-foreground">
                          /{totalVideosCount}
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {Math.round(overallMasteryPct)}% overall mastery
                      </p>
                    </div>
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#DDF4EC] text-[#16654B] dark:bg-mint">
                      <CheckCircle2 className="h-5 w-5" />
                    </div>
                  </CardContent>
                </Card>

                <Card className="bg-white dark:bg-card">
                  <CardContent className="flex items-center justify-between p-5">
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground">
                        Summaries &amp; Notes
                      </p>
                      <p className="mt-1 text-2xl font-bold text-brand-deep">{summarizedCount}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {transcriptsCount} transcripts ready
                      </p>
                    </div>
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F1EAFE] text-[#5B3CA6] dark:bg-lavender">
                      <Sparkles className="h-5 w-5" />
                    </div>
                  </CardContent>
                </Card>

                <Card className="bg-white dark:bg-card">
                  <CardContent className="flex items-center justify-between p-5">
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground">Est. Time Saved</p>
                      <p className="mt-1 text-2xl font-bold text-brand-deep">
                        {formatMinutesSaved(analytics?.estimated_time_saved_minutes ?? 0)}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {analytics?.average_quiz_score !== null &&
                        analytics?.average_quiz_score !== undefined
                          ? `Quiz avg: ${Math.round(analytics.average_quiz_score)}%`
                          : "From AI summaries"}
                      </p>
                    </div>
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FFF0DF] text-[#B85C0A] dark:bg-peach">
                      <Clock className="h-5 w-5" />
                    </div>
                  </CardContent>
                </Card>
              </>
            )}
          </div>

          {/* Primary Import Card */}
          <AddImportCard defaultMode="video" />

          {/* Empty state vs active workspace sections */}
          {!coursesQuery.isLoading && courses.length === 0 ? (
            <EmptyState
              icon={Youtube}
              title="Your learning library is empty"
              description="Paste any YouTube video or playlist link above to preview it, extract its transcript, and generate summaries, notes, flashcards, quizzes, and AI answers."
            />
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left 8 columns: Continue Learning, Recent Courses, Recent Notes */}
              <div className="space-y-6 lg:col-span-8">
                {continueCourse && (
                  <Card className="border-[#B9D5F8] bg-[#F3F8FF] dark:border-border dark:bg-card">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="orange">Continue Learning</Badge>
                        <span className="text-xs text-muted-foreground">
                          Studied {formatRelativeDate(continueCourse.last_studied_at)}
                        </span>
                      </div>
                      <CardTitle className="mt-1 text-lg">{continueCourse.title}</CardTitle>
                      <CardDescription>
                        {continueCourse.completed_videos} of {continueCourse.total_videos} videos
                        completed · {continueCourse.summarized_videos} summarized
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs font-medium">
                          <span>Course completion</span>
                          <span>{Math.round(continueCourse.completion_percentage)}%</span>
                        </div>
                        <ProgressBar value={continueCourse.completion_percentage} />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Link href={`/courses/${continueCourse.course_id}`}>
                          <Button size="sm">
                            <PlayCircle className="h-4 w-4" />
                            Open Course Workspace
                          </Button>
                        </Link>
                        <Link href={`/courses/${continueCourse.course_id}?tab=chat`}>
                          <Button variant="outline" size="sm">
                            Ask Course AI
                          </Button>
                        </Link>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Recent Courses */}
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0">
                    <div>
                      <CardTitle>Recent Courses</CardTitle>
                      <CardDescription>
                        Jump back into your imported videos and playlists.
                      </CardDescription>
                    </div>
                    <Link
                      href="/courses"
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      View all ({courses.length})
                    </Link>
                  </CardHeader>
                  <CardContent>
                    {coursesQuery.isLoading ? (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Skeleton className="h-28 w-full" />
                        <Skeleton className="h-28 w-full" />
                      </div>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-2">
                        {courses.slice(0, 4).map((course) => (
                          <Link
                            key={course.id}
                            href={`/courses/${course.id}`}
                            className="group flex flex-col justify-between rounded-lg border border-border bg-background p-3.5 transition-colors hover:border-primary/40 hover:bg-muted/30"
                          >
                            <div className="flex items-start gap-3">
                              {course.thumbnail_url ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={course.thumbnail_url}
                                  alt={course.title}
                                  className="h-14 w-24 shrink-0 rounded-md object-cover"
                                />
                              ) : (
                                <div className="flex h-14 w-24 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                                  <Youtube className="h-5 w-5" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="line-clamp-2 text-sm font-semibold group-hover:text-primary">
                                  {course.title}
                                </p>
                                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                  <CourseStatusBadge status={course.status} />
                                  <span className="text-[11px] text-muted-foreground">
                                    {course.total_videos} video
                                    {course.total_videos === 1 ? "" : "s"}
                                  </span>
                                </div>
                              </div>
                            </div>
                            <div className="mt-3 space-y-1">
                              <div className="flex justify-between text-[11px] text-muted-foreground">
                                <span>
                                  {course.completed_videos}/{course.total_videos} completed
                                </span>
                                <span>{Math.round(course.completion_percentage)}%</span>
                              </div>
                              <ProgressBar value={course.completion_percentage} className="h-1.5" />
                            </div>
                          </Link>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Recently Generated Notes */}
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0">
                    <div>
                      <CardTitle>Recently Generated Notes</CardTitle>
                      <CardDescription>
                        Structured summaries and editable study notes saved in your library.
                      </CardDescription>
                    </div>
                    <Link
                      href="/notes"
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      Open My Notes
                    </Link>
                  </CardHeader>
                  <CardContent>
                    {!analytics || analytics.recent_notes.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No study notes generated yet. Open any course or video with a ready
                        transcript and generate your first summary.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {analytics.recent_notes.slice(0, 4).map((note) => (
                          <Link
                            key={note.id}
                            href={
                              note.course_id
                                ? `/courses/${note.course_id}/videos/${note.video_id}?tab=notes`
                                : "/notes"
                            }
                            className="flex items-start justify-between gap-3 rounded-lg border border-border p-3 transition-colors hover:border-primary/40 hover:bg-muted/30"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2">
                                <FileText className="h-4 w-4 shrink-0 text-primary" />
                                <p className="truncate text-sm font-semibold">
                                  {note.video_title ?? "Untitled lecture"}
                                </p>
                              </div>
                              <p className="line-clamp-2 text-xs text-muted-foreground">
                                {note.short_summary}
                              </p>
                              {note.course_title && (
                                <p className="text-[11px] text-muted-foreground">
                                  Course: {note.course_title}
                                </p>
                              )}
                            </div>
                            <span className="shrink-0 text-[11px] text-muted-foreground">
                              {formatRelativeDate(note.updated_at)}
                            </span>
                          </Link>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Right 4 columns: Progress, Quiz Performance, Activity */}
              <div className="space-y-6 lg:col-span-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Course Mastery</CardTitle>
                    <CardDescription>Real completion across your saved courses.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {!analytics || analytics.course_progress.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No course progress yet.</p>
                    ) : (
                      analytics.course_progress.slice(0, 5).map((item) => (
                        <div key={item.course_id} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <Link
                              href={`/courses/${item.course_id}`}
                              className="truncate font-medium hover:text-primary"
                            >
                              {item.title}
                            </Link>
                            <span className="shrink-0 text-muted-foreground">
                              {Math.round(item.completion_percentage)}%
                            </span>
                          </div>
                          <ProgressBar value={item.completion_percentage} className="h-1.5" />
                        </div>
                      ))
                    )}
                    <div className="border-t border-border pt-3 text-xs text-muted-foreground">
                      Flashcards mastered: {analytics?.flashcards_known ?? 0}/
                      {analytics?.total_flashcards ?? 0}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Award className="h-4 w-4 text-primary" />
                      Recent Quiz Results
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {!analytics || analytics.recent_quiz_attempts.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No quiz attempts yet. Generate a quiz in any course to test recall.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {analytics.recent_quiz_attempts.slice(0, 4).map((attempt) => (
                          <div
                            key={attempt.id}
                            className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium">{attempt.quiz_title}</p>
                              <p className="text-muted-foreground">
                                {attempt.score}/{attempt.total_questions} correct
                              </p>
                            </div>
                            <Badge
                              variant={attempt.percentage >= 70 ? "success" : "warning"}
                              className="shrink-0"
                            >
                              {Math.round(attempt.percentage)}%
                            </Badge>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Activity className="h-4 w-4 text-primary" />
                      Recent Activity
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {!analytics || analytics.recent_activity.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No study events recorded yet.</p>
                    ) : (
                      <ul className="space-y-3">
                        {analytics.recent_activity.slice(0, 6).map((act, idx) => (
                          <li
                            key={`${act.kind}-${act.course_id}-${idx}`}
                            className="flex items-start justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <Link
                                href={`/courses/${act.course_id}`}
                                className="block truncate font-medium hover:text-primary"
                              >
                                {act.title}
                              </Link>
                              <p className="truncate text-muted-foreground">
                                {act.course_title}
                                {act.detail ? ` · ${act.detail}` : ""}
                              </p>
                            </div>
                            <span className="shrink-0 text-muted-foreground">
                              {formatRelativeDate(act.timestamp)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          )}
        </div>
      </AppShell>
    </RequireAuth>
  );
}
