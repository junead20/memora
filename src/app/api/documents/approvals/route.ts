// Admin approval queue — documents that failed (or bypassed) automatic validation.
// Approving makes a document's chunks retrievable in chat; rejecting records a reason
// that the uploader can read in the library.
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, jsonError } from "@/lib/api";
import prisma from "@/lib/prisma";

export async function GET() {
  const guard = await requireAdmin();
  if ("error" in guard) return guard.error;

  const documents = await prisma.document.findMany({
    where: { orgId: guard.user.orgId, status: "PENDING_APPROVAL" },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      title: true,
      sourceType: true,
      department: true,
      fileName: true,
      wordCount: true,
      createdAt: true,
      autoValidationMeta: true,
      uploadedBy: { select: { name: true, email: true } },
      _count: { select: { chunks: true } },
      chunks: {
        orderBy: { chunkIndex: "asc" },
        take: 1,
        select: { content: true }, // preview only — never ship embeddings
      },
    },
  });

  return NextResponse.json({
    documents: documents.map((d) => ({
      ...d,
      createdAt: d.createdAt.toISOString(),
      chunkCount: d._count.chunks,
      preview: d.chunks[0]?.content ?? "",
      chunks: undefined,
      _count: undefined,
    })),
  });
}

const actionSchema = z.object({
  documentId: z.string().min(1),
  action: z.enum(["APPROVE", "REJECT"]),
  reason: z.string().trim().max(500).optional(),
});

export async function POST(req: Request) {
  const guard = await requireAdmin();
  if ("error" in guard) return guard.error;
  const admin = guard.user;

  const parsed = actionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("documentId and a valid action are required", 400);
  const { documentId, action, reason } = parsed.data;

  if (action === "REJECT" && (!reason || reason.length < 3)) {
    return jsonError("A rejection reason is required so the uploader knows what to fix.", 400);
  }

  const document = await prisma.document.findFirst({
    where: { id: documentId, orgId: admin.orgId },
    select: { id: true, title: true, status: true, userId: true },
  });
  if (!document) return jsonError("Document not found", 404);
  if (document.status === "APPROVED") return jsonError("Document is already approved", 409);

  const nextStatus = action === "APPROVE" ? "APPROVED" : "REJECTED";

  await prisma.$transaction([
    prisma.document.update({
      where: { id: document.id },
      data: {
        status: nextStatus,
        rejectionReason: action === "REJECT" ? reason : null,
        reviewedById: admin.id,
      },
    }),
    prisma.activity.create({
      data: {
        type: action === "APPROVE" ? "DOCUMENT_APPROVED" : "DOCUMENT_REJECTED",
        userId: admin.id,
        orgId: admin.orgId,
        details: {
          documentId: document.id,
          documentTitle: document.title,
          uploaderId: document.userId,
          reason: action === "REJECT" ? reason : undefined,
        },
      },
    }),
  ]);

  return NextResponse.json({
    message: `Document ${action === "APPROVE" ? "approved" : "rejected"}`,
    status: nextStatus,
  });
}
