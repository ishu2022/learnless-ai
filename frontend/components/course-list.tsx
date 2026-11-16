"use client";

import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useCourses } from "@/hooks/use-courses";
import type { Course } from "@/types/course";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function CourseCard({ course }: { course: Course }) {
  return (
    <Link
      href={`/courses/${course.id}`}
      className="block rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
    >
      <Card className="overflow-hidden transition-colors hover:bg-muted">
        {course.thumbnail_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={course.thumbnail_url}
            alt=""
            loading="lazy"
            className="aspect-video w-full object-cover"
          />
        )}
        <CardContent className="flex flex-col gap-2 pt-4">
          <h3 className="font-semibold leading-snug">{course.title}</h3>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-muted-foreground">
              Added {formatDate(course.created_at)}
            </span>
            <Badge variant="muted" className="capitalize">
              {course.status}
            </Badge>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}

export function CourseList() {
  const { data, error, isLoading, isFetching, refetch } = useCourses();

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Loading your courses…</p>;
  }

  if (error) {
    return (
      <div role="alert" className="rounded-md bg-destructive/10 p-4 text-sm text-destructive">
        <p className="font-medium">
          {error instanceof Error ? error.message : "Could not load your courses."}
        </p>
        <Button variant="outline" className="mt-3" onClick={() => refetch()} disabled={isFetching}>
          {isFetching ? "Trying…" : "Try again"}
        </Button>
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <Card>
        <CardContent className="pt-5 text-sm text-muted-foreground">
          No courses yet. Paste a YouTube playlist link above to create your first one.
        </CardContent>
      </Card>
    );
  }

  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {data.map((course) => (
        <li key={course.id}>
          <CourseCard course={course} />
        </li>
      ))}
    </ul>
  );
}