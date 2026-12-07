"use client";

import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  FileText,
  Layers,
  ListChecks,
  MessageSquareText,
  Moon,
  PlayCircle,
  Sparkles,
  Sun,
  Youtube,
} from "lucide-react";
import Link from "next/link";

import { useAuth } from "@/components/auth-provider";
import { BrandLogo } from "@/components/brand-logo";
import { ServiceStatus } from "@/components/service-status";
import { useTheme } from "@/components/theme-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const FEATURES = [
  {
    icon: Youtube,
    title: "Single Video & Playlist Import",
    description:
      "Paste any YouTube video or full course playlist URL. Preview metadata instantly and organize everything in your workspace.",
  },
  {
    icon: FileText,
    title: "Timestamped Transcripts",
    description:
      "Extract and search structured captions, handle missing captions cleanly, paste custom notes, or click timestamps to jump in the video.",
  },
  {
    icon: Sparkles,
    title: "AI Summaries & Editable Notes",
    description:
      "Get concise overviews, key concepts, and structured Markdown study notes that you can edit, copy, or export anytime.",
  },
  {
    icon: Layers,
    title: "Active Recall Flashcards",
    description:
      "Generate deck cards per video or whole course, flip to test recall, and mark Known or Needs Revision with persisted progress.",
  },
  {
    icon: ListChecks,
    title: "Interactive Quizzes",
    description:
      "Take multiple-choice practice quizzes with instant grading, answer explanations, and score history stored in your profile.",
  },
  {
    icon: MessageSquareText,
    title: "Grounded Course AI Chat",
    description:
      "Ask questions in English, Hindi, or Hinglish. Every answer stays grounded in your course transcripts with timestamp citations.",
  },
];

const STEPS = [
  {
    step: "01",
    title: "Paste YouTube URL",
    description: "Import a single lecture or an entire multi-video playlist in one click.",
  },
  {
    step: "02",
    title: "Extract Transcript",
    description: "Automatic caption extraction with smart rate-limit protection and fallback paste.",
  },
  {
    step: "03",
    title: "Generate Study Kit",
    description: "Create AI summaries, structured notes, flashcards, and practice quizzes.",
  },
  {
    step: "04",
    title: "Ask AI & Track Mastery",
    description: "Query concepts with timestamp citations and monitor real completion analytics.",
  },
];

export default function LandingPage() {
  const { user } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-border bg-white/95 backdrop-blur-md dark:bg-card/95">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="shrink-0">
            <BrandLogo />
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-semibold text-brand-deep/80 md:flex">
            <a href="#features" className="transition-colors hover:text-[#2463A6]">
              Features
            </a>
            <a href="#how-it-works" className="transition-colors hover:text-[#2463A6]">
              How It Works
            </a>
            <a href="#why-learnless" className="transition-colors hover:text-[#2463A6]">
              Why LearnLess AI
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            {user ? (
              <Link href="/dashboard">
                <Button size="sm">
                  Open Workspace
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            ) : (
              <>
                <Link href="/login">
                  <Button variant="ghost" size="sm">
                    Sign in
                  </Button>
                </Link>
                <Link href="/register">
                  <Button size="sm">
                    Get Started
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="border-b border-border bg-[#EAF3FF] dark:bg-background">
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-12 sm:px-6 sm:pt-16 lg:pb-20">
          <div className="mx-auto max-w-3xl text-center">
            <Badge variant="orange" className="mb-5 px-3.5 py-1 text-xs shadow-sm">
              <Sparkles className="h-3.5 w-3.5 text-[#FF9B42]" />
              LearnLess AI — Learn More. Watch Less.
            </Badge>
            <h1 className="text-4xl font-extrabold tracking-tight text-brand-deep sm:text-5xl lg:text-6xl">
              Turn YouTube Lectures into{" "}
              <span className="text-[#2463A6] dark:text-primary">Structured Study Workspaces</span>
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Import a single video or an entire playlist. Extract timestamped transcripts, generate
              clean AI summaries and editable study notes, drill flashcards &amp; quizzes, and chat
              with an AI tutor grounded strictly in your course content.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link href={user ? "/dashboard" : "/register"}>
                <Button size="lg" className="px-7">
                  {user ? "Go to Dashboard" : "Start Learning Free"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <a href="#how-it-works">
                <Button variant="blue" size="lg">
                  <PlayCircle className="h-4 w-4" />
                  See How It Works
                </Button>
              </a>
            </div>
          </div>

          {/* Workspace Visual Preview Card */}
          <div className="mx-auto mt-12 max-w-5xl rounded-2xl border border-[#C6DDF9] bg-white p-3.5 shadow-[0_12px_36px_-8px_rgba(36,99,166,0.14)] sm:p-5 dark:border-border dark:bg-card">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-[#FF9B42]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#2463A6]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#38B28B]" />
                <span className="ml-2 text-xs font-semibold text-brand-deep">
                  Workspace Preview — Video Study Studio
                </span>
              </div>
              <Badge variant="primary">Side-by-side Player &amp; AI Notes</Badge>
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-5">
                <div className="flex aspect-video flex-col items-center justify-center rounded-xl border border-[#C8DFFA] bg-[#F3F8FF] p-6 text-center dark:border-border dark:bg-surface-blue">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#2463A6] text-white shadow-sm">
                    <PlayCircle className="h-6 w-6" />
                  </div>
                  <p className="mt-3 text-sm font-bold text-brand-deep">
                    Embedded Video + Clickable Chapters
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Click any transcript segment or AI citation to jump right to the timestamp.
                  </p>
                </div>
                <div className="rounded-xl border border-[#BFEAD9] bg-[#DDF4EC]/65 p-3.5 dark:border-border dark:bg-mint/50">
                  <p className="text-xs font-bold uppercase tracking-wide text-[#16654B] dark:text-[#84E7C1]">
                    Processing Pipeline
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs font-medium">
                    {[
                      "Video Imported",
                      "Transcript Extracted",
                      "Summary & Notes",
                      "Quiz & RAG Ready",
                    ].map((stage) => (
                      <div key={stage} className="flex items-center gap-1.5 text-foreground">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />
                        <span>{stage}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-[#F3F8FF] p-4 lg:col-span-7 dark:bg-surface-blue">
                <div className="flex flex-wrap gap-1.5 border-b border-border pb-3 text-xs font-semibold">
                  {["Summary", "Study Notes", "Transcript", "Flashcards", "Quiz", "Ask AI"].map(
                    (tab, idx) => (
                      <span
                        key={tab}
                        className={`rounded-lg px-2.5 py-1 ${
                          idx === 0
                            ? "bg-[#2463A6] text-white"
                            : "bg-white text-[#2463A6] border border-[#D4E4F8] dark:bg-card dark:text-foreground"
                        }`}
                      >
                        {tab}
                      </span>
                    ),
                  )}
                </div>

                <div className="mt-4 space-y-3">
                  <div className="rounded-xl border border-[#FFD4A8] bg-[#FFF0DF] p-3.5 dark:border-orange/40 dark:bg-peach">
                    <p className="text-xs font-bold text-[#9A4E08] dark:text-[#FFBE7B]">
                      Core Takeaway
                    </p>
                    <p className="mt-1 text-sm text-foreground">
                      Dense lecture explanations are distilled into scannable headings, key terms,
                      and active-recall prompts so you revise in 5 minutes instead of re-watching 45.
                    </p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-border bg-white p-3.5 dark:bg-card">
                      <p className="text-xs font-bold text-[#2463A6]">Ask AI Tutor</p>
                      <p className="mt-1 text-xs text-foreground">
                        &ldquo;Explain the intuition behind attention weights in simple Hinglish.&rdquo;
                      </p>
                      <p className="mt-2 text-[11px] font-semibold text-[#FF9B42]">
                        Grounded citation · 08:42
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#DDD1FA] bg-[#F1EAFE] p-3.5 dark:border-border dark:bg-lavender">
                      <p className="text-xs font-bold text-[#5B3CA6] dark:text-[#CDBBFA]">
                        Active Recall
                      </p>
                      <p className="mt-1 text-xs text-foreground">
                        Flashcard mastery tracking &amp; auto-graded MCQ quizzes synced to Postgres.
                      </p>
                      <p className="mt-2 text-[11px] font-semibold text-success">
                        Known / Needs Revision saved
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Everything Needed to Learn Faster from Video
          </h2>
          <p className="mt-3 text-sm text-muted-foreground sm:text-base">
            Every tab works together in one cohesive study hub backed by your personal PostgreSQL
            knowledge base.
          </p>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature, idx) => {
            const Icon = feature.icon;
            const iconThemes = [
              "bg-[#EAF3FF] text-[#2463A6]",
              "bg-[#DDF4EC] text-[#16654B]",
              "bg-[#FFF0DF] text-[#B85C0A]",
              "bg-[#F1EAFE] text-[#5B3CA6]",
              "bg-[#DDF4EC] text-[#16654B]",
              "bg-[#EAF3FF] text-[#2463A6]",
            ];
            return (
              <Card key={feature.title} className="bg-white transition-shadow hover:shadow-md dark:bg-card">
                <CardContent className="p-6">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl ${iconThemes[idx % iconThemes.length]}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-brand-deep">{feature.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {feature.description}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="border-y border-border bg-white py-16 sm:py-20 dark:bg-card">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">How LearnLess AI Works</h2>
            <p className="mt-3 text-sm text-muted-foreground sm:text-base">
              Go from raw video URL to active recall and progress analytics in four clear steps.
            </p>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((item) => (
              <Card key={item.step} className="bg-[#F3F8FF] dark:bg-surface-blue">
                <CardContent className="p-6">
                  <span className="inline-flex rounded-lg bg-[#FF9B42] px-2.5 py-1 text-xs font-bold text-[#173353]">
                    STEP {item.step}
                  </span>
                  <h3 className="mt-4 text-base font-bold text-brand-deep">{item.title}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{item.description}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Why LearnLess AI + Live Status */}
      <section id="why-learnless" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="grid items-start gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <Badge variant="orange">Built for Real Students &amp; Self-Learners</Badge>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Grounded Answers, Multilingual Support, Real Progress
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
              Unlike generic chat wrappers, LearnLess AI retrieves chunks directly from your
              course transcripts (including English, Hindi, and Hinglish videos), cites exact video
              timestamps, and clearly tells you when a topic is outside the imported lectures.
            </p>
            <div className="grid gap-3 pt-2 sm:grid-cols-2">
              {[
                { icon: BookOpen, label: "Editable Markdown Study Notes Library", tone: "bg-[#F3F8FF]" },
                { icon: BarChart3, label: "Real Completion & Time-Saved Analytics", tone: "bg-[#DDF4EC]" },
                { icon: MessageSquareText, label: "Follow-Up Context & Source Citations", tone: "bg-[#FFF0DF]" },
                { icon: CheckCircle2, label: "Per-User JWT & Data Isolation", tone: "bg-[#F1EAFE]" },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.label}
                    className={`flex items-center gap-2.5 rounded-xl border border-border px-3.5 py-3 text-sm font-medium ${item.tone} dark:bg-card`}
                  >
                    <Icon className="h-4 w-4 shrink-0 text-[#2463A6]" />
                    <span>{item.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            <ServiceStatus />
            <Card className="border-[#174A83] bg-[#2463A6] text-white">
              <CardContent className="p-6">
                <h3 className="text-lg font-bold text-white">Ready to study smarter?</h3>
                <p className="mt-1.5 text-sm text-white/85">
                  Create your account or sign in to turn your next YouTube lecture into summaries,
                  notes, flashcards, and quizzes.
                </p>
                <div className="mt-4 flex flex-wrap gap-2.5">
                  <Link href={user ? "/dashboard" : "/register"}>
                    <Button size="sm">
                      {user ? "Open Dashboard" : "Create Free Account"}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                  {!user && (
                    <Link href="/login">
                      <Button
                        variant="outline"
                        size="sm"
                        className="border-white/40 bg-white/10 text-white hover:bg-white/20"
                      >
                        Sign in
                      </Button>
                    </Link>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      <footer className="border-t border-border bg-white py-8 dark:bg-card">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <BrandLogo />
          <p>LearnLess AI — AI-Powered YouTube Learning Workspace. Learn More. Watch Less.</p>
        </div>
      </footer>
    </div>
  );
}
