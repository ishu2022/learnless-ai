"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useCreateCourse } from "@/hooks/use-courses";
import { ApiError } from "@/lib/api";
import { fieldErrorsFrom } from "@/lib/form-errors";

export function AddPlaylistForm() {
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [savedTitle, setSavedTitle] = useState<string | null>(null);
  const mutation = useCreateCourse();

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSavedTitle(null);

    try {
      const course = await mutation.mutateAsync(url.trim());
      setSavedTitle(course.title);
      setUrl("");
    } catch (err) {
      if (err instanceof ApiError) {
        // Backend validation problems come as a list; everything else has one message.
        const fields = fieldErrorsFrom(err);
        setError(fields.playlist_url ?? err.message);
      } else {
        setError("Something went wrong. Please try again.");
      }
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Add a playlist</CardTitle>
        <p className="text-sm text-muted-foreground">
          Paste a public YouTube playlist link to save it as a course.
        </p>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <FormField id="playlist_url" label="YouTube playlist link" error={error ?? undefined}>
            <Input
              id="playlist_url"
              name="playlist_url"
              type="text"
              placeholder="https://www.youtube.com/playlist?list=..."
              required
              maxLength={2048}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={mutation.isPending}
            />
          </FormField>

          {savedTitle && (
            <p role="status" className="rounded-md bg-success/10 p-3 text-sm text-success">
              Saved &ldquo;{savedTitle}&rdquo; to your courses.
            </p>
          )}

          <div className="flex items-center gap-3">
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? "Saving playlist…" : "Save playlist"}
            </Button>
            {mutation.isPending && (
              <p className="text-sm text-muted-foreground">
                Fetching the playlist from YouTube. Long playlists can take a few seconds.
              </p>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}