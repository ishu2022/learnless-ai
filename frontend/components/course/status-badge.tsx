import { Badge } from "@/components/ui/badge";

export function CourseStatusBadge({ status }: { status: string }) {
  switch (status) {
    case "ready":
      return <Badge variant="success">Ready</Badge>;
    case "partial":
      return <Badge variant="warning">Partial</Badge>;
    case "processing":
      return <Badge variant="primary">Processing</Badge>;
    case "failed":
      return <Badge variant="destructive">Failed</Badge>;
    default:
      return <Badge variant="muted">Pending</Badge>;
  }
}

export function VideoStatusBadge({ status }: { status: string }) {
  switch (status) {
    case "ready":
      return <Badge variant="success">Transcript ready</Badge>;
    case "processing":
      return <Badge variant="primary">Processing</Badge>;
    case "no_transcript":
      return <Badge variant="muted">No captions</Badge>;
    case "rate_limited":
      return <Badge variant="warning">Rate limited</Badge>;
    case "unavailable":
      return <Badge variant="destructive">Unavailable</Badge>;
    case "failed":
      return <Badge variant="destructive">Failed</Badge>;
    default:
      return <Badge variant="muted">Pending</Badge>;
  }
}
