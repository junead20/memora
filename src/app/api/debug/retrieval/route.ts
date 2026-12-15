// Debug endpoint to see what chunks are being retrieved for a query
import { requireOrgUser, jsonError } from "@/lib/api";
import { retrieveContext } from "@/lib/ai/rag";
import { z } from "zod";

const querySchema = z.object({
  query: z.string().min(1).max(1000),
  limit: z.number().int().min(1).max(20).optional(),
});

export async function POST(req: Request) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const user = guard.user;

  const body = await req.json().catch(() => null);
  const parsed = querySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid request", 400);
  }

  const { query, limit = 10 } = parsed.data;

  try {
    const startTime = Date.now();
    const citations = await retrieveContext(query, user, limit);
    const retrievalMs = Date.now() - startTime;

    return Response.json({
      query,
      retrievalMs,
      citationsFound: citations.length,
      citations: citations.map((c) => ({
        chunkId: c.chunkId,
        documentTitle: c.documentTitle,
        documentId: c.documentId,
        department: c.department,
        similarity: c.similarity,
        matchType: c.matchType,
        page: c.page,
        heading: c.heading,
        authorName: c.authorName,
        createdAt: c.createdAt,
        contentPreview: c.content.slice(0, 300) + (c.content.length > 300 ? "..." : ""),
        contentLength: c.content.length,
      })),
    });
  } catch (error) {
    console.error("Debug retrieval error:", error);
    return jsonError(
      error instanceof Error ? error.message : "Retrieval failed",
      500
    );
  }
}
