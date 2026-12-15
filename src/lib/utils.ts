// Small dependency-free helpers shared by server and client code.

export function slugify(text: string): string {
  const slug = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  return slug || "workspace";
}

export function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function relativeTime(iso: string | Date): string {
  const then = typeof iso === "string" ? new Date(iso).getTime() : iso.getTime();
  const seconds = Math.round((Date.now() - then) / 1000);
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(then).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** Splits text on citation markers like [1] / [2] so the UI can render them as chips. */
export function splitCitations(text: string): { text: string; cite?: number }[] {
  const out: { text: string; cite?: number }[] = [];
  const regex = /\[(\d{1,2})\]/g;
  let last = 0;
  for (const match of text.matchAll(regex)) {
    const index = match.index ?? 0;
    if (index > last) out.push({ text: text.slice(last, index) });
    out.push({ text: match[0], cite: Number(match[1]) });
    last = index + match[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export const DEPARTMENT_LABELS: Record<string, string> = {
  GENERAL: "General",
  ENGINEERING: "Engineering",
  HR: "HR",
  FINANCE: "Finance",
  OPERATIONS: "Operations",
  SALES: "Sales",
  LEGAL: "Legal",
};

export const SOURCE_TYPE_LABELS: Record<string, string> = {
  DOCUMENT: "Document",
  EMAIL: "Email thread",
  CHAT: "Chat export",
  MEETING_NOTES: "Meeting notes",
  MANUAL_ENTRY: "Manual entry",
};

export const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Admin",
  MANAGER: "Team manager",
  MEMBER: "Member",
  VIEWER: "Viewer",
};
