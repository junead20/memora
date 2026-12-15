// Document detail — full text + metadata for the library viewer.
// Access is enforced server-side via the shared visibility rules.
import { requireOrgUser, jsonError } from "@/lib/api";
import { canViewDocument, canDeleteDocument } from "@/lib/access";
import prisma from "@/lib/prisma";

export async function GET(req: Request) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const user = guard.user;

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return jsonError("Document ID required", 400);

  const doc = await prisma.document.findFirst({
    where: { id },
    select: {
      id: true,
      title: true,
      content: true,
      fileName: true,
      mimeType: true,
      fileSize: true,
      pageCount: true,
      wordCount: true,
      sourceType: true,
      sourceUrl: true,
      tags: true,
      department: true,
      sharedWithDepartments: true,
      status: true,
      rejectionReason: true,
      autoValidationMeta: true,
      embeddingModel: true,
      orgId: true,
      userId: true,
      createdAt: true,
      uploadedBy: { select: { name: true, email: true } },
      teams: { select: { team: { select: { status: true, managerId: true, members: { select: { userId: true } } } } } },
      reviewedById: true,
      _count: { select: { chunks: true } },
    },
  });

  if (!doc || !canViewDocument(user, doc)) return jsonError("Document not found", 404);

  const { orgId: _orgId, userId: _userId, reviewedById: _reviewedById, teams: _teams, _count, ...rest } = doc;
  return Response.json({
    ...rest,
    createdAt: doc.createdAt.toISOString(),
    canDelete: canDeleteDocument(user, doc),
    chunkCount: _count.chunks,
  });
}
