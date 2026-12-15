// Document library listing + deletion.
// Workspace admins see all documents; other users see approved documents from
// their approved team memberships only. Deletion is org-scoped and team-aware.
import { NextResponse } from "next/server";
import { requireOrgUser, jsonError } from "@/lib/api";
import { libraryWhere, canDeleteDocument } from "@/lib/access";
import { getEmbeddingProvider } from "@/lib/ai/embeddings";
import prisma from "@/lib/prisma";
import { Prisma, SourceType, DocumentStatus } from "@/generated/prisma/client";

export async function GET(req: Request) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const user = guard.user;

  const { searchParams } = new URL(req.url);
  const page = Math.max(parseInt(searchParams.get("page") || "1", 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(searchParams.get("limit") || "9", 10) || 9, 1), 50);
  const search = searchParams.get("search")?.trim() ?? "";
  const type = searchParams.get("type") ?? "";
  const status = searchParams.get("status") ?? "";

  // Department + approval scoping is applied here, inside the query.
  const filters: Prisma.DocumentWhereInput[] = [libraryWhere(user)];

  if (search) {
    filters.push({
      OR: [
        { title: { contains: search, mode: "insensitive" } },
        { tags: { has: search.replace(/^#/, "") } },
      ],
    });
  }
  if (type && (Object.values(SourceType) as string[]).includes(type)) {
    filters.push({ sourceType: type as SourceType });
  }
  if (status && (Object.values(DocumentStatus) as string[]).includes(status)) {
    filters.push({ status: status as DocumentStatus });
  }
  const where: Prisma.DocumentWhereInput = { AND: filters };

  const [documents, total] = await Promise.all([
    prisma.document.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        sourceType: true,
        status: true,
        department: true,
        tags: true,
        wordCount: true,
        embeddingModel: true,
        createdAt: true,
        uploadedBy: { select: { name: true, email: true } },
        _count: { select: { chunks: true } },
      },
    }),
    prisma.document.count({ where }),
  ]);

  return NextResponse.json({
    documents: documents.map((d) => ({
      ...d,
      chunkCount: d._count.chunks,
      createdAt: d.createdAt.toISOString(),
      _count: undefined,
    })),
    pagination: { page, limit, total, totalPages: Math.max(Math.ceil(total / limit), 1) },
    viewerRole: user.role,
    activeModel: getEmbeddingProvider().model,
  });
}

export async function DELETE(req: Request) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const user = guard.user;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return jsonError("Document ID required", 400);

  const document = await prisma.document.findFirst({
    where: { id, orgId: user.orgId },
    select: { id: true, orgId: true, title: true, userId: true, status: true, department: true, teams: { select: { team: { select: { managerId: true } } } } },
  });
  if (!document) return jsonError("Document not found", 404);
  if (!canDeleteDocument(user, document)) {
    return jsonError("You can only delete documents you uploaded", 403);
  }

  await prisma.$transaction([
    prisma.document.delete({ where: { id } }), // chunks cascade
    prisma.activity.create({
      data: {
        type: "KNOWLEDGE_UPDATED",
        userId: user.id,
        orgId: user.orgId,
        details: { action: "DELETE_DOCUMENT", documentId: id, documentTitle: document.title },
      },
    }),
  ]);

  return NextResponse.json({ message: "Document deleted successfully" });
}
