"use client";

import { useRouter } from "next/navigation";

import { HubCourseWorkspace } from "@/components/course/hub-course-picker";
import { TranscriptsTab } from "@/components/course/transcripts-tab";
import { AppShell } from "@/components/layout/app-shell";
import { RequireAuth } from "@/components/require-auth";

export default function TranscriptsHubPage() {
  const router = useRouter();

  return (
    <RequireAuth>
      <AppShell title="Transcripts">
        <HubCourseWorkspace
          emptyTitle="No courses or videos yet"
          emptyDescription="Import a YouTube video or playlist first to extract, search, and edit lecture transcripts."
        >
          {(course) => (
            <TranscriptsTab
              course={course}
              onSeekTimestamp={(seconds) => {
                const target =
                  course.videos.find((v) => v.has_transcript) ?? course.videos[0];
                if (target) {
                  router.push(
                    `/courses/${course.id}/videos/${target.id}?tab=transcript&t=${Math.floor(seconds)}`,
                  );
                }
              }}
            />
          )}
        </HubCourseWorkspace>
      </AppShell>
    </RequireAuth>
  );
}
