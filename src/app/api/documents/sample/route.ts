// Loads the bundled sample_dataset/*.md files into the caller's organization.
// Lets a fresh workspace (and the paper's evaluation harness) get a realistic
// knowledge base in one click. Duplicates are skipped, never re-ingested.
import { promises as fs } from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { requireOrgUser, jsonError } from "@/lib/api";
import { processDocument, IngestionError } from "@/lib/documents/processor";
import { Department, SourceType } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";

const DATASET_DIR = path.join(process.cwd(), "sample_dataset");

const DEPARTMENTS: Record<string, Department> = {
  eng: "ENGINEERING",
  fin: "FINANCE",
  hr: "HR",
  legal: "LEGAL",
  ops: "OPERATIONS",
};

export async function POST() {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const user = guard.user;
  if (user.role === "VIEWER") return jsonError("Viewers cannot add documents", 403);
  const uploadTeam = user.role === "ADMIN" ? null : await prisma.team.findFirst({
    where: { orgId: user.orgId, status: "APPROVED", members: { some: { userId: user.id } } },
    select: { id: true, department: true },
    orderBy: { createdAt: "asc" },
  });
  if (user.role !== "ADMIN" && !uploadTeam) return jsonError("Join an approved team before adding sample documents", 403);

  let files: string[];
  try {
    files = (await fs.readdir(DATASET_DIR)).filter((f) => f.endsWith(".md")).sort();
  } catch {
    return jsonError("Sample dataset is not available on this deployment.", 404);
  }
  if (files.length === 0) return jsonError("Sample dataset is empty.", 404);

  const results: { file: string; title: string; status: string }[] = [];
  const failures: { file: string; error: string }[] = [];

  for (const file of files) {
    const buffer = await fs.readFile(path.join(DATASET_DIR, file));
    const firstHeading = buffer.toString("utf8").match(/^#\s+(.+)$/m)?.[1]?.trim();
    const baseName = file.replace(/\.md$/, "");
    const prefix = baseName.split("_")[0] ?? "";
    const words = baseName.replace(/_/g, " ").split(" ").slice(1);

    try {
      const result = await processDocument(
        {
          title: firstHeading ?? baseName.replace(/_/g, " "),
          buffer,
          filename: file,
          mimeType: "text/markdown",
          sourceType: SourceType.DOCUMENT,
          department: user.role === "ADMIN" ? (DEPARTMENTS[prefix] ?? "GENERAL") : uploadTeam!.department,
          uploaderRole: user.role,
          userId: user.id,
          orgId: user.orgId,
          teamId: uploadTeam?.id,
          tags: words.filter((w) => w.length > 2).slice(0, 4),
        },
      );
      results.push({ file, title: result.title, status: result.status });
    } catch (error) {
      if (error instanceof IngestionError && error.status === 409) {
        results.push({ file, title: firstHeading ?? baseName, status: "SKIPPED_DUPLICATE" });
      } else {
        failures.push({ file, error: error instanceof Error ? error.message : "Ingestion failed" });
      }
    }
  }

  return NextResponse.json({
    message: `${results.filter((r) => r.status !== "SKIPPED_DUPLICATE").length} sample document(s) loaded.`,
    results,
    failures,
  });
}
