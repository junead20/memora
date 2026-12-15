// Semantic + keyword search over approved organizational memory (no LLM synthesis).
// Used by the Expert Finder and any "search" UI.
import { requireOrgUser, jsonError } from "@/lib/api";
import { retrieveContext } from "@/lib/ai/rag";

export async function GET(req: Request) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;

  const { searchParams } = new URL(req.url);
  const query = searchParams.get("query")?.trim() ?? "";
  const limit = Math.min(Math.max(parseInt(searchParams.get("limit") || "8", 10) || 8, 1), 20);
  if (!query) return jsonError("Search query required", 400);
  if (query.length > 500) return jsonError("Query is too long (500 characters max)", 400);

  const startedAt = Date.now();
  const results = await retrieveContext(query, guard.user, limit);

  return Response.json({ results, latencyMs: Date.now() - startedAt });
}
