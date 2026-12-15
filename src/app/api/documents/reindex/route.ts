// Re-index endpoint — re-embeds documents whose vectors were produced by a different
// embedding model (e.g. after adding OPENAI_API_KEY, or changing the model).
// Admin only; processes in bounded batches so a request never runs unbounded.
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, jsonError } from "@/lib/api";
import { reindexDocument, IngestionError } from "@/lib/documents/processor";
import { getEmbeddingProvider } from "@/lib/ai/embeddings";
import prisma from "@/lib/prisma";

const BATCH_LIMIT = 40;

const bodySchema = z.object({ documentId: z.string().min(1).optional() });

export async function GET() {
  const guard = await requireAdmin();
  if ("error" in guard) return guard.error;

  const provider = getEmbeddingProvider();
  const stale = await prisma.document.count({
    where: { orgId: guard.user.orgId, embeddingModel: { not: provider.model } },
  });

  return NextResponse.json({ staleDocuments: stale, activeModel: provider.model });
}

export async function POST(req: Request) {
  const guard = await requireAdmin();
  if ("error" in guard) return guard.error;
  const admin = guard.user;

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return jsonError("Invalid request body", 400);
  const { documentId } = parsed.data;

  const provider = getEmbeddingProvider();
  const where = {
    orgId: admin.orgId,
    ...(documentId ? { id: documentId } : { embeddingModel: { not: provider.model } }),
  };

  const targets = await prisma.document.findMany({
    where,
    orderBy: { createdAt: "asc" },
    take: BATCH_LIMIT,
    select: { id: true, title: true },
  });
  if (targets.length === 0) {
    return NextResponse.json({ reindexed: [], failed: [], remaining: 0, message: "Everything is already up to date." });
  }

  const reindexed: { id: string; title: string; chunks: number }[] = [];
  const failed: { id: string; title: string; error: string }[] = [];

  // Sequential on purpose: keeps embedding API usage predictable and avoids timeouts.
  for (const target of targets) {
    try {
      const chunks = await reindexDocument(target.id, admin.orgId);
      reindexed.push({ id: target.id, title: target.title, chunks });
    } catch (error) {
      const message = error instanceof IngestionError ? error.message : "Embedding failed";
      failed.push({ id: target.id, title: target.title, error: message });
      // A provider failure (quota/network) will fail every remaining document too.
      if (!(error instanceof IngestionError)) break;
    }
  }

  const remaining = await prisma.document.count({
    where: { orgId: admin.orgId, embeddingModel: { not: provider.model } },
  });

  await prisma.activity.create({
    data: {
      type: "DOCUMENT_REINDEXED",
      userId: admin.id,
      orgId: admin.orgId,
      details: { count: reindexed.length, failed: failed.length, model: provider.model },
    },
  });

  return NextResponse.json({
    reindexed,
    failed,
    remaining,
    message:
      remaining > 0
        ? `${reindexed.length} document(s) re-indexed. ${remaining} still pending — run again to continue.`
        : `${reindexed.length} document(s) re-indexed with ${provider.model}.`,
  });
}
