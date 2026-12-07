"use client";

import { Check, Copy, ExternalLink, MessageSquare, Send, Trash2 } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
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

function AssistantBubble({
  msg,
  onSeekTimestamp,
}: {
  msg: ChatMessage;
  onSeekTimestamp?: (seconds: number, youtubeVideoId: string) => void;
}) {
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopied(true);
      showToast("Answer copied to clipboard.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast("Could not copy answer.", "error");
    }
  }

  return (
    <div className="flex flex-col gap-2 self-start rounded-2xl rounded-tl-sm border border-[#D4E4F8] bg-white p-4 shadow-sm sm:max-w-[85%] dark:border-border dark:bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-brand-deep">LearnLess AI Tutor</span>
          {msg.generation_mode === "demo" && <Badge variant="warning">Demo Extractive</Badge>}
          {msg.generation_mode === "ai" && <Badge variant="success">AI</Badge>}
          {!msg.answered_from_course && (
            <Badge variant="destructive">Not found in course material</Badge>
          )}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy answer"
          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
          {copied ? "Copied" : "Copy"}
        </button>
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
                  className="rounded-md bg-background p-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {onSeekTimestamp && t !== null ? (
                      <button
                        type="button"
                        onClick={() => onSeekTimestamp(t, src.youtube_video_id)}
                        className="inline-flex items-center gap-1 text-left font-medium text-primary hover:underline"
                      >
                        Video #{src.position + 1}: {src.video_title} ({formatTimestamp(src.start_seconds)})
                      </button>
                    ) : (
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
                    )}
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
  focusVideoId,
  onSeekTimestamp,
  onGoToTranscripts,
}: {
  course: CourseDetail;
  focusVideoId?: string;
  onSeekTimestamp?: (seconds: number, youtubeVideoId: string) => void;
  onGoToTranscripts: () => void;
}) {
  const { showToast } = useToast();
  const { data: messages, isLoading, error, refetch } = useChatHistory(course.id);
  const askMutation = useAskCourseAssistant(course.id);
  const clearMutation = useClearChatHistory(course.id);

  const [input, setInput] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const hasContent = course.videos.some(
    (v) => v.has_transcript || v.has_summary || v.status === "ready",
  );
  const activeVideo = focusVideoId
    ? course.videos.find((v) => v.id === focusVideoId)
    : undefined;

  const suggestions = activeVideo
    ? [
        `What are the main concepts explained in "${activeVideo.title}"?`,
        `Summarize "${activeVideo.title}" in simple terms.`,
        `Give key exam takeaways from "${activeVideo.title}".`,
      ]
    : [
        `What are the main topics covered in "${course.title}"?`,
        "Summarize the key takeaways from the ready videos.",
        "Explain the most important concept in simple terms.",
      ];

  async function sendQuestion(question: string) {
    const trimmed = question.trim();
    if (!trimmed) return;
    setActionError(null);
    setInput("");
    try {
      await askMutation.mutateAsync({ message: trimmed, videoId: focusVideoId ?? null });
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
      setConfirmClear(false);
      showToast("Conversation cleared.");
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
              {activeVideo ? `Ask AI · ${activeVideo.title}` : "Ask AI About This Course"}
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Retrieves strictly from your extracted transcripts and summaries (English, Hindi &amp;
              Hinglish supported).
            </p>
          </div>
          {messages && messages.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              disabled={clearMutation.isPending}
              onClick={() => setConfirmClear(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              New chat
            </Button>
          )}
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          {!hasContent && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
              <span>
                Extract transcripts first so the assistant can answer from your course material.
              </span>
              <Button variant="outline" size="sm" onClick={onGoToTranscripts}>
                Go to Transcript
              </Button>
            </div>
          )}

          {isLoading ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-12 w-2/3 self-end" />
              <Skeleton className="h-24 w-3/4" />
            </div>
          ) : error ? (
            <div role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              <p>{error instanceof Error ? error.message : "Could not load chat history."}</p>
              <Button variant="outline" size="sm" className="mt-2" onClick={() => refetch()}>
                Try again
              </Button>
            </div>
          ) : !messages || messages.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-center">
              <p className="text-sm font-medium">
                Ask any question about &ldquo;{activeVideo ? activeVideo.title : course.title}&rdquo;
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Answers cite source videos and timestamps. If something isn&apos;t covered, the
                assistant will tell you.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {suggestions.map((sample) => (
                  <Button
                    key={sample}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={askMutation.isPending}
                    onClick={() => sendQuestion(sample)}
                  >
                    {sample}
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex max-h-[520px] flex-col gap-3 overflow-y-auto rounded-xl border border-[#D7E6FA] bg-[#F3F8FF] p-4 dark:border-border dark:bg-surface-blue/60">
              {messages.map((msg) =>
                msg.role === "user" ? (
                  <div
                    key={msg.id}
                    className="self-end rounded-2xl rounded-tr-sm bg-[#2463A6] px-4 py-2.5 text-sm text-white shadow-sm sm:max-w-[80%] dark:bg-primary dark:text-primary-foreground"
                  >
                    {msg.content}
                  </div>
                ) : (
                  <AssistantBubble
                    key={msg.id}
                    msg={msg}
                    onSeekTimestamp={onSeekTimestamp}
                  />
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
              placeholder="Ask a question about this course (English, Hindi, or Hinglish)…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={2000}
              disabled={askMutation.isPending}
            />
            <Button
              type="submit"
              className="shrink-0"
              disabled={askMutation.isPending || input.trim() === ""}
            >
              <Send className="h-4 w-4" />
              {askMutation.isPending ? "Sending…" : "Send"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmClear}
        title="Start a new conversation?"
        description="This clears the saved chat history for this course. Transcripts, summaries, flashcards, and quizzes are not affected."
        confirmLabel="Clear chat"
        destructive
        pending={clearMutation.isPending}
        onConfirm={handleClear}
        onCancel={() => setConfirmClear(false)}
      />
    </section>
  );
}
