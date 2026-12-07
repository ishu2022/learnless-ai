"use client";

import { ArrowRight, Youtube } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { CourseStatusBadge } from "@/components/course/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useCourse, useCourses } from "@/hooks/use-courses";
import type { CourseDetail } from "@/types/course";

export function HubCourseWorkspace({
  emptyTitle,
  emptyDescription,
  children,
}: {
  emptyTitle: string;
  emptyDescription: string;
  children: (course: CourseDetail) => React.ReactNode;
}) {
  const coursesQuery = useCourses();
  const courses = coursesQuery.data ?? [];
  const [selectedCourseId, setSelectedCourseId] = useState<string>("");

  useEffect(() => {
    if (!selectedCourseId && courses.length > 0) {
      setSelectedCourseId(courses[0].id);
    } else if (
      selectedCourseId &&
      courses.length > 0 &&
      !courses.some((c) => c.id === selectedCourseId)
    ) {
      setSelectedCourseId(courses[0].id);
    }
  }, [courses, selectedCourseId]);

  const activeId = selectedCourseId || courses[0]?.id || "";
  const courseQuery = useCourse(activeId);

  if (coursesQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (coursesQuery.isError) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
      >
        {coursesQuery.error instanceof Error
          ? coursesQuery.error.message
          : "Could not load your courses."}
      </div>
    );
  }

  if (courses.length === 0) {
    return (
      <EmptyState
        icon={Youtube}
        title={emptyTitle}
        description={emptyDescription}
        action={
          <Link href="/dashboard">
            <Button size="sm">
              Import Video or Playlist
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        }
      />
    );
  }

  const selectedSummary = courses.find((c) => c.id === activeId);

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-col gap-1.5 sm:max-w-lg">
            <label htmlFor="hub-course-select" className="text-xs font-medium text-muted-foreground">
              Select Course or Video Workspace
            </label>
            <select
              id="hub-course-select"
              value={activeId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.total_videos} video{c.total_videos === 1 ? "" : "s"})
                </option>
              ))}
            </select>
          </div>

          {selectedSummary && (
            <div className="flex flex-wrap items-center gap-2.5">
              <CourseStatusBadge status={selectedSummary.status} />
              <span className="text-xs text-muted-foreground">
                {selectedSummary.ready_transcripts}/{selectedSummary.total_videos} transcripts
              </span>
              <Link href={`/courses/${selectedSummary.id}`}>
                <Button variant="outline" size="sm">
                  Open Course
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>
          )}
        </CardContent>
      </Card>

      {courseQuery.isLoading ? (
        <Skeleton className="h-72 w-full" />
      ) : courseQuery.isError || !courseQuery.data ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          Could not load workspace details for the selected course.
        </div>
      ) : (
        children(courseQuery.data)
      )}
    </div>
  );
}
