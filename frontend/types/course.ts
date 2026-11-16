// Mirrors the backend's course schemas (backend/app/schemas/course.py).

export interface Video {
  id: string;
  position: number; // 0-based position in the playlist
  youtube_video_id: string;
  title: string;
  duration_seconds: number | null;
  thumbnail_url: string | null;
  status: string; // "pending" or "unavailable" for now
}

export interface Course {
  id: string;
  title: string;
  playlist_id: string;
  playlist_url: string;
  thumbnail_url: string | null;
  status: string; // "pending" for now
  status_message: string | null;
  created_at: string; // ISO date text
  updated_at: string;
}

// One course with its videos, in playlist order.
export interface CourseDetail extends Course {
  videos: Video[];
}