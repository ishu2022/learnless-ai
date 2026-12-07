"use client";

import { ExternalLink, MessageSquare, Send, Trash2 } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  useAskCourseAssistant,
  useChatHistory,
  useClearChatHistory,
} from "@/hooks/use-course-learning";
import type { ChatMessage, CourseDetail } from "@/types/course";

function formatTimestamp(seconds: number | null): string {
  if (seconds === null) return "";
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function AssistantBubble({ msg }: { msg: ChatMessage }) {
  return (
    <div className="flex flex-col gap-2 self-start rounded-lg border border-border bg-muted/40 p-4 sm:max-w-[85%]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-primary">AI Course Assistant</span>
        {msg.generation_mode === "demo" && <Badge variant="muted">Demo Extractive</Badge>}
        {msg.generation_mode === "ai" && <Badge variant="success">AI</Badge>}
        {!msg.answered_from_course && (
          <Badge variant="destructive">Not found in course material</Badge>
        )}
      </div>

      <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</p>

      {msg.sources.length > 0 && (
        <div className="mt-1 border-t border-border pt-2">
          <p className="text-xs font-semibold text-muted-foreground">Source videos</p>
          <ul className="mt-1.5 flex flex-col gap-1.5">
            {msg.sources.map((src, idx) => {
              const t = src.start_seconds !== null ? Math.floor(src.start_seconds) : null;
              const ytUrl =
                t !== null
                  ? `https://www.youtube.com/watch?v=${src.youtube_video_id}&t=${t}s`
                  : `https://www.youtube.com/watch?v=${src.youtube_video_id}`;
              return (
                <li
                  key={`${src.video_id}-${src.source_type}-${idx}`}
                  className="rounded-md bg-background p-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <a
                      href={ytUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                    >
                      Video #{src.position + 1}: {src.video_title}
                      {src.start_seconds !== null && ` (${formatTimestamp(src.start_seconds)})`}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <Badge variant="muted" className="capitalize">
                      {src.source_type}
                    </Badge>
                  </div>
                  <p className="mt-1 line-clamp-2 text-muted-foreground">{src.excerpt}</p>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

export function AskAiTab({
  course,
  onGoToTranscripts,
}: {
  course: CourseDetail;
  onGoToTranscripts: () => void;
}) {
  const { data: messages, isLoading, error, refetch } = useChatHistory(course.id);
  const askMutation = useAskCourseAssistant(course.id);
  const clearMutation = useClearChatHistory(course.id);

  const [input, setInput] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const hasContent = course.videos.some(
    (v) => v.has_transcript || v.has_summary || v.status === "ready",
  );

  async function sendQuestion(question: string) {
    const trimmed = question.trim();
    if (!trimmed) return;
    setActionError(null);
    setInput("");
    try {
      await askMutation.mutateAsync(trimmed);
    } catch (err) {
      setInput(trimmed);
      setActionError(err instanceof Error ? err.message : "Could not send message.");
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await sendQuestion(input);
  }

  async function handleClear() {
    setActionError(null);
    try {
      await clearMutation.mutateAsync();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not clear chat history.");
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-primary" />
              Ask AI About This Course
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Answers are retrieved strictly from this course&apos;s transcripts and summaries with
              source video citations.
            </p>
          </div>
          {messages && messages.length > 0 && (
            <Button
              variant="outline"
              className="gap-1.5 text-xs"
              disabled={clearMutation.isPending}
              onClick={handleClear}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {clearMutation.isPending ? "Clearing…" : "Clear history"}
            </Button>
          )}
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          {!hasContent && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
              <span>
                Extract transcripts first so the assistant can search this course&apos;s material.
              </span>
              <Button variant="outline" className="text-xs" onClick={onGoToTranscripts}>
                Go to Transcripts
              </Button>
            </div>
          )}

          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading conversation…</p>
          ) : error ? (
            <div role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              <p>{error instanceof Error ? error.message : "Could not load chat history."}</p>
              <Button variant="outline" className="mt-2" onClick={() => refetch()}>
                Try again
              </Button>
            </div>
          ) : !messages || messages.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-center">
              <p className="text-sm font-medium">Ask any question about &ldquo;{course.title}&rdquo;</p>
              <p className="mt-1 text-xs text-muted-foreground">
                If a topic is not covered in the course videos, the assistant will tell you.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {[
                  "What are the main concepts taught in this course?",
                  "Summarize the key takeaways from the first video.",
                  "Explain the most important topic in simple terms.",
                ].map((sample) => (
                  <Button
                    key={sample}
                    type="button"
                    variant="outline"
                    className="text-xs"
                    disabled={askMutation.isPending}
                    onClick={() => sendQuestion(sample)}
                  >
                    {sample}
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex max-h-[520px] flex-col gap-3 overflow-y-auto pr-1">
              {messages.map((msg) =>
                msg.role === "user" ? (
                  <div
                    key={msg.id}
                    className="self-end rounded-lg bg-primary px-4 py-2.5 text-sm text-primary-foreground sm:max-w-[80%]"
                  >
                    {msg.content}
                  </div>
                ) : (
                  <AssistantBubble key={msg.id} msg={msg} />
                ),
              )}
              {askMutation.isPending && (
                <p className="self-start text-xs text-muted-foreground">
                  Searching course material and generating answer…
                </p>
              )}
            </div>
          )}

          {actionError && (
            <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {actionError}
            </p>
          )}

          <form onSubmit={handleSubmit} className="flex gap-2">
            <Input
              type="text"
              placeholder="Ask a question about this course…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={2000}
              disabled={askMutation.isPending}
            />
            <Button
              type="submit"
              className="shrink-0 gap-1.5"
              disabled={askMutation.isPending || input.trim() === ""}
            >
              <Send className="h-4 w-4" />
              {askMutation.isPending ? "Sending…" : "Send"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}
