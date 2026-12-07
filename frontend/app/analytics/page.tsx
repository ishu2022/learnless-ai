"use client";

import {
  Activity,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Flame,
  Info,
  Layers,
  MessageSquareText,
  Sparkles,
} from "lucide-react";
import Link from "next/link";

import { CourseStatusBadge } from "@/components/course/status-badge";
import { AppShell } from "@/components/layout/app-shell";
import { RequireAuth } from "@/components/require-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { CircularProgress, ProgressBar } from "@/components/ui/progress-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnalyticsOverview } from "@/hooks/use-course-learning";
import { formatMinutesSaved, formatRelativeDate } from "@/lib/format";

export default function AnalyticsPage() {
  const { data: analytics, isLoading, isError, error } = useAnalyticsOverview();

  return (
    <RequireAuth>
      <AppShell
        title="Progress & Analytics"
        actions={
          <Link href="/courses">
            <Button variant="outline" size="sm">
              My Courses
            </Button>
          </Link>
        }
      >
        {isLoading ? (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-28 w-full" />
              ))}
            </div>
            <Skeleton className="h-72 w-full" />
          </div>
        ) : isError || !analytics ? (
          <div
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            {error instanceof Error ? error.message : "Could not load analytics."}
          </div>
        ) : analytics.total_courses === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="No study analytics yet"
            description="Import your first video or playlist, complete lectures, review flashcards, and take a quiz to see real PostgreSQL-backed progress here."
            action={
              <Link href="/dashboard">
                <Button size="sm">
                  Go to Dashboard
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            }
          />
        ) : (
          <div className="space-y-6">
            {/* Primary KPI Row */}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Card className="bg-white dark:bg-card">
                <CardContent className="flex items-center justify-between p-5">
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground">Overall Completion</p>
                    <p className="mt-1 text-2xl font-bold text-brand-deep">
                      {analytics.completed_videos}/{analytics.total_videos}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {analytics.remaining_videos} videos remaining
                    </p>
                  </div>
                  <CircularProgress value={analytics.overall_completion_percentage} size={56} />
                </CardContent>
              </Card>

              <Card className="bg-white dark:bg-card">
                <CardContent className="flex items-center justify-between p-5">
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground">Est. Time Saved</p>
                    <p className="mt-1 text-2xl font-bold text-brand-deep">
                      {formatMinutesSaved(analytics.estimated_time_saved_minutes)}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {analytics.videos_summarized} videos summarized
                    </p>
                  </div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FFF0DF] text-[#B85C0A] dark:bg-peach">
                    <Clock className="h-5 w-5" />
                  </div>
                </CardContent>
              </Card>

              <Card className="bg-white dark:bg-card">
                <CardContent className="flex items-center justify-between p-5">
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground">Average Quiz Score</p>
                    <p className="mt-1 text-2xl font-bold text-brand-deep">
                      {analytics.average_quiz_score !== null
                        ? `${Math.round(analytics.average_quiz_score)}%`
                        : "—"}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {analytics.total_quiz_attempts} attempt
                      {analytics.total_quiz_attempts === 1 ? "" : "s"} across{" "}
                      {analytics.total_quizzes} quizzes
                    </p>
                  </div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F1EAFE] text-[#5B3CA6] dark:bg-lavender">
                    <Award className="h-5 w-5" />
                  </div>
                </CardContent>
              </Card>

              <Card className="bg-white dark:bg-card">
                <CardContent className="flex items-center justify-between p-5">
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground">Study Streak</p>
                    <p className="mt-1 text-2xl font-bold text-brand-deep">{analytics.learning_streak_days}d</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {analytics.total_chat_messages} AI questions asked
                    </p>
                  </div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#DDF4EC] text-[#16654B] dark:bg-mint">
                    <Flame className="h-5 w-5" />
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Flashcard Mastery + Study Pipeline Summary */}
            <div className="grid gap-6 lg:grid-cols-12">
              <Card className="lg:col-span-6">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-primary" />
                    Flashcard Mastery Breakdown
                  </CardTitle>
                  <CardDescription>
                    Tracked from your Know / Needs Revision flashcard review actions.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="rounded-xl border border-[#BFEAD9] bg-[#DDF4EC] p-3 dark:border-border dark:bg-mint">
                      <p className="text-xl font-bold text-[#16654B] dark:text-[#84E7C1]">
                        {analytics.flashcards_known}
                      </p>
                      <p className="text-xs text-muted-foreground">Known</p>
                    </div>
                    <div className="rounded-xl border border-[#FFD1A1] bg-[#FFF0DF] p-3 dark:border-border dark:bg-peach">
                      <p className="text-xl font-bold text-[#9A4E08] dark:text-[#FFBE7B]">
                        {analytics.flashcards_need_revision}
                      </p>
                      <p className="text-xs text-muted-foreground">Needs Revision</p>
                    </div>
                    <div className="rounded-xl border border-[#DDD1FA] bg-[#F1EAFE] p-3 dark:border-border dark:bg-lavender">
                      <p className="text-xl font-bold text-[#5B3CA6] dark:text-[#CDBBFA]">
                        {Math.max(
                          0,
                          analytics.total_flashcards -
                            analytics.flashcards_known -
                            analytics.flashcards_need_revision,
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">Unreviewed</p>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>
                        Mastered {analytics.flashcards_known} of {analytics.total_flashcards} cards
                      </span>
                      <span>{analytics.total_flashcard_reviews} total reviews</span>
                    </div>
                    <ProgressBar
                      value={
                        analytics.total_flashcards > 0
                          ? (analytics.flashcards_known / analytics.total_flashcards) * 100
                          : 0
                      }
                    />
                  </div>
                </CardContent>
              </Card>

              <Card className="lg:col-span-6">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary" />
                    Content &amp; AI Activity
                  </CardTitle>
                  <CardDescription>
                    Real totals across transcripts, summaries, quizzes, and chat.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-lg border border-border p-3">
                      <p className="text-xs text-muted-foreground">Transcripts Extracted</p>
                      <p className="mt-1 text-lg font-semibold">
                        {analytics.videos_with_transcripts} / {analytics.total_videos}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border p-3">
                      <p className="text-xs text-muted-foreground">AI Questions Asked</p>
                      <p className="mt-1 flex items-center gap-1.5 text-lg font-semibold">
                        <MessageSquareText className="h-4 w-4 text-primary" />
                        {analytics.total_chat_messages}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>
                      <strong>Time-saved methodology:</strong> {analytics.time_saved_method}
                    </span>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Course Progress Breakdown */}
            <Card>
              <CardHeader>
                <CardTitle>Course-by-Course Progress</CardTitle>
                <CardDescription>
                  Completion percentage, transcript coverage, flashcards mastered, and quiz averages.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {analytics.course_progress.map((cp) => (
                  <div
                    key={cp.course_id}
                    className="flex flex-col gap-3 rounded-lg border border-border p-4 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/courses/${cp.course_id}`}
                          className="text-sm font-semibold hover:text-primary"
                        >
                          {cp.title}
                        </Link>
                        <CourseStatusBadge status={cp.status} />
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span>
                          Videos: {cp.completed_videos}/{cp.total_videos}
                        </span>
                        <span>Transcripts: {cp.ready_transcripts}</span>
                        <span>Summaries: {cp.summarized_videos}</span>
                        <span>
                          Flashcards known: {cp.flashcards_known}/{cp.flashcard_count}
                        </span>
                        <span>
                          Quiz avg:{" "}
                          {cp.average_quiz_score !== null
                            ? `${Math.round(cp.average_quiz_score)}%`
                            : "—"}
                        </span>
                        <span>Studied {formatRelativeDate(cp.last_studied_at)}</span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-4">
                      <div className="w-36 space-y-1">
                        <div className="flex justify-between text-xs font-medium">
                          <span>Completion</span>
                          <span>{Math.round(cp.completion_percentage)}%</span>
                        </div>
                        <ProgressBar value={cp.completion_percentage} className="h-1.5" />
                      </div>
                      <Link href={`/courses/${cp.course_id}`}>
                        <Button variant="outline" size="sm">
                          Open
                        </Button>
                      </Link>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Recent Quiz Attempts & Activity */}
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Award className="h-4 w-4 text-primary" />
                    Recent Quiz Attempts
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {analytics.recent_quiz_attempts.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No quiz attempts recorded yet.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {analytics.recent_quiz_attempts.map((a) => (
                        <div
                          key={a.id}
                          className="flex items-center justify-between rounded-md border border-border px-3.5 py-2.5 text-sm"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium">{a.quiz_title}</p>
                            <p className="text-xs text-muted-foreground">
                              {a.score}/{a.total_questions} correct ·{" "}
                              {formatRelativeDate(a.created_at)}
                            </p>
                          </div>
                          <Badge variant={a.percentage >= 70 ? "success" : "warning"}>
                            {Math.round(a.percentage)}%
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
                    Activity Timeline
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {analytics.recent_activity.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No recent activity.</p>
                  ) : (
                    <ul className="space-y-3">
                      {analytics.recent_activity.map((act, idx) => (
                        <li
                          key={`${act.kind}-${act.course_id}-${idx}`}
                          className="flex items-start justify-between gap-3 border-b border-border/60 pb-2.5 last:border-b-0 last:pb-0 text-xs"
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
      </AppShell>
    </RequireAuth>
  );
}
