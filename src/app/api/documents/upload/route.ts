// Document ingestion endpoint.
// Streams newline-delimited JSON progress events so the browser can show the pipeline
// live: parsing → validating → chunking → embedding → indexing → done.
import { requireOrgUser, jsonError } from "@/lib/api";
import { processDocument, IngestionError } from "@/lib/documents/processor";
import { createProgressStream } from "@/lib/stream";
import { rateLimit } from "@/lib/rate-limit";
import {
  SUPPORTED_EXTENSIONS,
  getFileExtension,
  isSupportedFile,
} from "@/lib/documents/parser";
import {
  MAX_UPLOAD_BYTES,
  MAX_PASTED_CHARS,
  MAX_TAGS,
  MAX_TAG_LENGTH,
} from "@/lib/ai/config";
import { z } from "zod";
import prisma from "@/lib/prisma";
import type { SourceType, Department } from "@/generated/prisma/client";

const metaSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200, "Title is too long (200 chars max)"),
  sourceType: z.enum(["DOCUMENT", "EMAIL", "CHAT", "MEETING_NOTES", "MANUAL_ENTRY"]),
  department: z.enum(["GENERAL", "ENGINEERING", "HR", "FINANCE", "OPERATIONS", "SALES", "LEGAL"]),
  sharedWith: z.enum(["ADMIN_ONLY", "ALL", "GENERAL", "ENGINEERING", "HR", "FINANCE", "OPERATIONS", "SALES", "LEGAL"]).optional(),
  teamId: z.string().optional(),
  teamIds: z.array(z.string()).max(100).optional(),
  tags: z.string().max(MAX_TAGS * (MAX_TAG_LENGTH + 2)).optional(),
  sourceUrl: z.string().url().max(500).optional(),
});

/** Reject disguised binaries: check magic bytes against the declared extension. */
function matchesSignature(buffer: Buffer, extension: string): boolean {
  const head = buffer.subarray(0, 8);
  if (extension === "pdf") return head.subarray(0, 5).toString("latin1") === "%PDF-";
  if (extension === "docx") return head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;

  // Text formats: must be mostly printable UTF-8 (no NUL bytes, valid decode)
  const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
  if (sample.includes(0)) return false;
  const decoded = sample.toString("utf8");
  const replacementRatio = (decoded.match(/\uFFFD/g) ?? []).length / Math.max(decoded.length, 1);
  return replacementRatio < 0.1;
}

export async function POST(req: Request) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const user = guard.user;

  if (user.role === "VIEWER") return jsonError("Viewers have read-only access and cannot upload", 403);

  const limit = rateLimit(`upload:${user.id}`, 30, 60_000);
  if (!limit.ok) return jsonError("Too many uploads. Please wait a minute.", 429);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonError("Invalid form data", 400);
  }

  const file = form.get("file");
  const pastedText = form.get("text");
  const rawTeamIds = form.get("teamIds");
  let submittedTeamIds: unknown;
  if (rawTeamIds) {
    try {
      submittedTeamIds = JSON.parse(String(rawTeamIds));
    } catch {
      return jsonError("Invalid team selection", 400);
    }
  }
  const parsedMeta = metaSchema.safeParse({
    title: form.get("title"),
    sourceType: form.get("sourceType"),
    department: form.get("department"),
    sharedWith: form.get("sharedWith") || undefined,
    teamId: form.get("teamId") || undefined,
    teamIds: submittedTeamIds,
    tags: form.get("tags") ?? undefined,
    sourceUrl: form.get("sourceUrl") ?? undefined,
  });
  if (!parsedMeta.success) {
    return jsonError(parsedMeta.error.issues[0]?.message ?? "Invalid document metadata", 400);
  }
  const meta = parsedMeta.data;
  const selectedTeamIds = user.role === "ADMIN" ? [...new Set(meta.teamIds ?? [])] : (meta.teamId ? [meta.teamId] : []);
  const selectedDepartmentTeams = user.role === "ADMIN" && meta.sharedWith && meta.sharedWith !== "ALL" && meta.sharedWith !== "ADMIN_ONLY"
    ? await prisma.team.findMany({
        where: { orgId: user.orgId, status: "APPROVED", department: meta.sharedWith as Department },
        select: { id: true },
      })
    : [];
  const sharedWithDepartments = user.role === "ADMIN"
    ? meta.sharedWith === "ADMIN_ONLY"
      ? []
      : meta.sharedWith === "ALL"
        ? ["GENERAL", "ENGINEERING", "HR", "FINANCE", "OPERATIONS", "SALES", "LEGAL"] as Department[]
        : selectedDepartmentTeams.length > 0
          ? []
          : [((meta.sharedWith as Department | undefined) ?? meta.department) as Department]
    : [];
  const documentDepartment = user.role === "ADMIN"
    ? (meta.sharedWith === "ALL" || meta.sharedWith === "ADMIN_ONLY" ? "GENERAL" : ((meta.sharedWith as Department | undefined) ?? meta.department) as Department)
    : meta.department as Department;

  if (user.role !== "ADMIN" && !meta.teamId) {
    return jsonError("Select one of your approved teams for this document", 400);
  }
  if (user.role !== "ADMIN" && meta.teamId) {
    const team = await prisma.team.findFirst({
      where: {
        id: meta.teamId,
        orgId: user.orgId,
        status: "APPROVED",
        department: meta.department as Department,
        members: { some: { userId: user.id } },
      },
      select: { id: true },
    });
    if (!team) return jsonError("Choose an approved team you belong to and its department", 403);
  }
  if (user.role === "ADMIN" && selectedTeamIds.length > 0) {
    if (meta.sharedWith === "ALL" || meta.sharedWith === "ADMIN_ONLY") return jsonError("Choose one department before selecting teams", 400);
    const matchingTeams = selectedDepartmentTeams.filter((team) => selectedTeamIds.includes(team.id));
    if (matchingTeams.length !== selectedTeamIds.length) return jsonError("One or more selected teams are not approved teams in this department", 400);
  }

  // Build the buffer + filename from either a file upload or pasted text
  let buffer: Buffer;
  let filename: string;
  let mimeType: string | undefined;

  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_UPLOAD_BYTES) return jsonError("File is too large. The maximum size is 10 MB.", 413);

    const extension = getFileExtension(file.name);
    if (!isSupportedFile(file.name)) {
      return jsonError(
        `Unsupported file type ".${extension}". Supported: ${SUPPORTED_EXTENSIONS.join(", ").toUpperCase()}.`,
        415,
      );
    }
    buffer = Buffer.from(await file.arrayBuffer());
    if (!matchesSignature(buffer, extension)) {
      return jsonError("File content does not match its extension (binary or corrupted file).", 415);
    }
    filename = file.name;
    mimeType = file.type || undefined;
  } else if (typeof pastedText === "string" && pastedText.trim().length > 0) {
    if (pastedText.length > MAX_PASTED_CHARS) {
      return jsonError("Pasted text is too long (400k characters max).", 413);
    }
    buffer = Buffer.from(pastedText, "utf8");
    filename = `${meta.title.replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "note"}.txt`;
    mimeType = "text/plain";
  } else {
    return jsonError("No file or text uploaded", 400);
  }

  const tags = (meta.tags ?? "")
    .split(",")
    .map((t) => t.trim().replace(/^#/, ""))
    .filter(Boolean)
    .slice(0, MAX_TAGS);
  if (tags.some((tag) => tag.length > MAX_TAG_LENGTH)) {
    return jsonError(`Each tag must be at most ${MAX_TAG_LENGTH} characters`, 400);
  }

  // Stream progress while the pipeline runs
  const { stream, send, close } = createProgressStream();
  const startedAt = Date.now();

  (async () => {
    send({ stage: "receiving", message: `Received ${filename} (${(buffer.length / 1024).toFixed(1)} KB)` });
    try {
      const result = await processDocument(
        {
          title: meta.title,
          buffer,
          filename,
          mimeType,
          sourceType: meta.sourceType as SourceType,
          department: documentDepartment,
          sharedWithDepartments,
          uploaderRole: user.role,
          userId: user.id,
          orgId: user.orgId,
          teamId: user.role === "ADMIN" ? undefined : meta.teamId,
          teamIds: selectedTeamIds,
          tags,
          sourceUrl: meta.sourceUrl,
        },
        send,
      );

      // Notify all admins in the organization about the document upload (except if uploader is admin)
      if (user.role !== "ADMIN") {
        await prisma.activity.create({
          data: {
            type: "DOCUMENT_UPLOADED",
            userId: user.id,
            orgId: user.orgId,
            details: {
              documentId: result.id,
              documentTitle: meta.title,
              uploaderName: user.name,
              uploaderEmail: user.email,
              department: documentDepartment,
              status: result.status,
              notifyAdmins: true,
            },
          },
        });
      }

      send({
        stage: "done",
        message:
          result.status === "APPROVED"
            ? "Indexed and live in organizational memory."
            : "Indexed — waiting for admin approval before it becomes searchable.",
        data: { ...result, durationMs: Date.now() - startedAt },
      });
    } catch (error) {
      const status = error instanceof IngestionError ? error.status : 500;
      send({
        stage: "error",
        message: error instanceof Error ? error.message : "Ingestion failed unexpectedly.",
        data: { status },
      });
    } finally {
      close();
    }
  })();

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
    },
  });
}
