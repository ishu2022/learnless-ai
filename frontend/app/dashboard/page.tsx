"use client";

import { AddPlaylistForm } from "@/components/add-playlist-form";
import { useAuth } from "@/components/auth-provider";
import { CourseList } from "@/components/course-list";
import { RequireAuth } from "@/components/require-auth";
import { Button } from "@/components/ui/button";

function DashboardContent() {
  const { user, logout } = useAuth();
  if (!user) return null;

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-8 px-6 py-12">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Welcome, {user.full_name}</h1>
          <p className="mt-1 text-muted-foreground">Learn More. Watch Less.</p>
          <p className="mt-1 text-sm text-muted-foreground">Signed in as {user.email}</p>
        </div>
        <Button variant="outline" onClick={() => logout()}>
          Sign out
        </Button>
      </header>

      <AddPlaylistForm />

      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold">Your courses</h2>
        <CourseList />
      </section>
    </main>
  );
}

export default function DashboardPage() {
  return (
    <RequireAuth>
      <DashboardContent />
    </RequireAuth>
  );
}