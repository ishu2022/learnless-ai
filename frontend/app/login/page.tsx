"use client";

import { ArrowRight, CheckCircle2, Eye, EyeOff, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useAuth } from "@/components/auth-provider";
import { BrandLogo } from "@/components/brand-logo";
import { RedirectToDashboard } from "@/components/redirect-to-dashboard";
import { useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api";
import { fieldErrorsFrom } from "@/lib/form-errors";

export default function LoginPage() {
  const router = useRouter();
  const { status, login } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setSubmitting(true);

    try {
      await login({ email: email.trim(), password });
      router.replace("/dashboard");
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(fieldErrorsFrom(err));
        setError(err.message);
      } else {
        setError("Could not reach the server. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (status === "authenticated") {
    return <RedirectToDashboard />;
  }

  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-2">
        {/* Left Brand Panel */}
        <div className="hidden flex-col justify-between border-r border-border bg-[#F3F8FF] p-10 lg:flex dark:bg-card">
          <Link href="/">
            <BrandLogo />
          </Link>
          <div className="max-w-md space-y-5">
            <h1 className="text-3xl font-extrabold tracking-tight text-brand-deep">
              Welcome back to your AI study studio.
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Pick up right where you left off — review your saved lecture notes, drill
              flashcards, take practice quizzes, and ask timestamped questions.
            </p>
            <ul className="space-y-3 text-sm">
              {[
                { text: "Single YouTube videos & multi-lecture playlists", bg: "bg-white" },
                { text: "Editable Markdown study notes & summaries", bg: "bg-[#FFF0DF]" },
                { text: "Course-scoped AI chat with source timestamps", bg: "bg-[#DDF4EC]" },
              ].map((item) => (
                <li
                  key={item.text}
                  className={`flex items-center gap-2.5 rounded-xl border border-border px-3.5 py-2.5 ${item.bg} dark:bg-surface-blue`}
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2463A6]" />
                  <span>{item.text}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-xs font-medium text-muted-foreground">LearnLess AI · Learn More. Watch Less.</p>
        </div>

        {/* Right Form Panel */}
        <div className="relative flex items-center justify-center px-4 py-12 sm:px-6">
          <div className="absolute right-4 top-4 flex items-center gap-2 sm:right-6 sm:top-6">
            <Link href="/" className="text-xs font-medium text-muted-foreground hover:text-foreground">
              Home
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {resolvedTheme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>

          <Card className="w-full max-w-md shadow-md">
            <CardHeader>
              <div className="mb-2 lg:hidden">
                <BrandLogo />
              </div>
              <CardTitle className="text-xl">Sign in to LearnLess AI</CardTitle>
              <CardDescription>
                Enter your account credentials to open your learning workspace.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                {error && (
                  <div
                    role="alert"
                    className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                  >
                    {error}
                  </div>
                )}

                <FormField id="email" label="Email" error={fieldErrors.email}>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </FormField>

                <FormField id="password" label="Password" error={fieldErrors.password}>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Your password"
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </FormField>

                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting ? "Signing in…" : "Sign in"}
                  {!submitting && <ArrowRight className="h-4 w-4" />}
                </Button>
              </form>

              <p className="mt-5 text-center text-sm text-muted-foreground">
                Don&apos;t have an account?{" "}
                <Link href="/register" className="font-medium text-primary hover:underline">
                  Create one
                </Link>
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
  );
}
