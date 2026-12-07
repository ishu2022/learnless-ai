"use client";

import { useRouter } from "next/navigation";

import { AskAiTab } from "@/components/course/ask-ai-tab";
import { HubCourseWorkspace } from "@/components/course/hub-course-picker";
import { AppShell } from "@/components/layout/app-shell";
import { RequireAuth } from "@/components/require-auth";

export default function ChatHubPage() {
  const router = useRouter();

  return (
    <RequireAuth>
      <AppShell title="AI Chat">
        <HubCourseWorkspace
          emptyTitle="No course knowledge base yet"
          emptyDescription="Import a YouTube lecture or playlist and extract transcripts so LearnLess AI can answer questions with timestamped citations."
        >
          {(course) => (
            <AskAiTab
              course={course}
              onGoToTranscripts={() => router.push(`/courses/${course.id}?tab=transcripts`)}
              onSeekTimestamp={(seconds, youtubeVideoId) => {
                const target = youtubeVideoId
                  ? course.videos.find((v) => v.youtube_video_id === youtubeVideoId)
                  : course.videos[0];
                if (target) {
                  router.push(
                    `/courses/${course.id}/videos/${target.id}?tab=chat&t=${Math.floor(seconds)}`,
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
