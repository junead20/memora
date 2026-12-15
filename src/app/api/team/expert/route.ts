// Subject-matter expert finder: runs a retrieval query and ranks the authors of the
// most relevant documents. Lets a new hire see *who* wrote the knowledge they found.
import { requireOrgUser, jsonError } from "@/lib/api";
import { retrieveContext } from "@/lib/ai/rag";
import prisma from "@/lib/prisma";

export async function GET(req: Request) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;

  const query = new URL(req.url).searchParams.get("query")?.trim() ?? "";
  if (!query) return jsonError("Query parameter required", 400);
  if (query.length > 500) return jsonError("Query is too long (500 characters max)", 400);

  const matches = await retrieveContext(query, guard.user, 10);
  if (matches.length === 0) return Response.json({ experts: [] });

  // Aggregate evidence per author
  const byAuthor = new Map<
    string,
    { relevance: number; documentIds: Set<string>; topDocument: string }
  >();
  for (const match of matches) {
    const key = match.documentId;
    // group by document owner later; first bucket by document
    const bucket = byAuthor.get(key) ?? { relevance: 0, documentIds: new Set<string>(), topDocument: match.documentTitle };
    bucket.relevance = Math.max(bucket.relevance, match.similarity);
    bucket.documentIds.add(key);
    byAuthor.set(key, bucket);
  }

  const documents = await prisma.document.findMany({
    where: { id: { in: [...byAuthor.keys()] }, orgId: guard.user.orgId, status: "APPROVED" },
    select: {
      id: true,
      title: true,
      uploadedBy: { select: { id: true, name: true, email: true, role: true, department: true } },
    },
  });

  const experts = new Map<
    string,
    {
      userId: string;
      userName: string;
      userEmail: string;
      role: string;
      department: string;
      relevance: number;
      documents: { id: string; title: string }[];
    }
  >();

  for (const doc of documents) {
    const evidence = byAuthor.get(doc.id);
    if (!evidence || !doc.uploadedBy) continue;
    const entry = experts.get(doc.uploadedBy.id) ?? {
      userId: doc.uploadedBy.id,
      userName: doc.uploadedBy.name || doc.uploadedBy.email,
      userEmail: doc.uploadedBy.email,
      role: doc.uploadedBy.role,
      department: doc.uploadedBy.department,
      relevance: 0,
      documents: [],
    };
    entry.relevance = Math.max(entry.relevance, evidence.relevance);
    entry.documents.push({ id: doc.id, title: doc.title });
    experts.set(doc.uploadedBy.id, entry);
  }

  return Response.json({
    experts: [...experts.values()]
      .sort((a, b) => b.documents.length - a.documents.length || b.relevance - a.relevance)
      .slice(0, 5),
  });
}
