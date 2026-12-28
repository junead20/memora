// Ingestion pipeline: hash → parse → validate → chunk → embed → persist.
//
// Status rules:
//  - Admin uploads are approved immediately.
//  - Member uploads are auto-approved when the organization allows it AND the content
//    scan passes cleanly (quality >= 75, no sensitive data); otherwise they are queued
//    for admin review (PENDING_APPROVAL).
// Embeddings are produced by the active provider and tagged on the document
// (embeddingModel) so retrieval never mixes vector spaces.
import crypto from "crypto";
import prisma from "../prisma";
import { parseDocument } from "./parser";
import { validateDocumentContent } from "./validator";
import { chunkDocument } from "../ai/chunking";
import { embedTexts, getEmbeddingProvider } from "../ai/embeddings";
import { Role, SourceType, DocumentStatus, Department } from "../../generated/prisma/enums";
import type { ProgressEvent } from "../stream";

/** Error carrying an HTTP status so routes can respond precisely. */
export class IngestionError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "IngestionError";
    this.status = status;
  }
}

export interface IngestionInput {
  title: string;
  /** File bytes, or the pasted text for manual entries. */
  buffer: Buffer;
  filename: string;
  mimeType?: string;
  sourceType: SourceType;
  department: Department;
  sharedWithDepartments?: Department[];
  uploaderRole: Role;
  userId: string;
  orgId: string;
  teamId?: string;
  teamIds?: string[];
  sourceUrl?: string;
  tags?: string[];
}

export interface IngestionResult {
  id: string;
  title: string;
  status: DocumentStatus;
  chunkCount: number;
  qualityScore: number;
  warnings: string[];
  sensitiveDataDetected: boolean;
  embeddingModel: string;
  pageCount: number | null;
  wordCount: number;
}

export async function processDocument(
  input: IngestionInput,
  onProgress?: (event: ProgressEvent) => void,
): Promise<IngestionResult> {
  const report = (stage: ProgressEvent["stage"], message: string, data?: ProgressEvent["data"]) =>
    onProgress?.({ stage, message, data });

  const org = await prisma.organization.findUnique({
    where: { id: input.orgId },
    select: { chunkSize: true, chunkOverlap: true, autoApprove: true },
  });

  // 1. Duplicate detection (per organization, by content hash)
  const fileHash = crypto.createHash("sha256").update(input.buffer).digest("hex");
  const existingDoc = await prisma.document.findFirst({
    where: { orgId: input.orgId, fileHash },
    select: { title: true },
  });
  if (existingDoc) {
    throw new IngestionError(
      `This exact content has already been uploaded to your organization ("${existingDoc.title}").`,
      409,
    );
  }

  // 2. Extract raw text
  report("parsing", `Extracting text from ${input.filename}…`);
  let parsed;
  try {
    parsed = await parseDocument(input.buffer, input.filename);
  } catch (error) {
    throw new IngestionError(error instanceof Error ? error.message : "Failed to read the file", 422);
  }
  if (!parsed.text || parsed.text.trim() === "") {
    throw new IngestionError("The uploaded file contains no readable text.", 422);
  }

  // 3. Automated content validation
  report("validating", "Scanning for quality and sensitive data…");
  const validation = validateDocumentContent(parsed.text, input.filename);

  // 4. Approval status
  const autoApprove = org?.autoApprove ?? true;
  const status: DocumentStatus =
    input.uploaderRole === Role.ADMIN || (autoApprove && validation.autoApproved)
      ? DocumentStatus.APPROVED
      : DocumentStatus.PENDING_APPROVAL;

  // 5. Structure-aware chunking with the organization's tuned sizes
  report("chunking", "Splitting into semantic chunks…");
  const chunks = chunkDocument(parsed, org?.chunkSize ?? 1000, org?.chunkOverlap ?? 150);
  if (chunks.length === 0) {
    throw new IngestionError("Failed to split document content into chunks.", 422);
  }

  // 6. Embeddings with the active provider (tagged on the document)
  const provider = getEmbeddingProvider();
  report(
    "embedding",
    `Embedding ${chunks.length} chunk${chunks.length === 1 ? "" : "s"} with ${
      provider.provider === "openai" ? provider.model : "the local embedding model"
    }…`,
  );
  let vectors: number[][];
  try {
    vectors = await embedTexts(chunks.map((c) => c.content));
  } catch (error) {
    throw new IngestionError(
      error instanceof Error ? error.message : "Embedding provider failed",
      502,
    );
  }

  // 7. Persist atomically
  report("indexing", "Storing chunks and vectors…");
  const documentTeamIds = input.teamIds?.length ? input.teamIds : input.teamId ? [input.teamId] : [];
  const document = await prisma.$transaction(
    async (tx) => {
      const doc = await tx.document.create({
        data: {
          title: input.title,
          fileHash,
          fileName: input.filename,
          mimeType: input.mimeType,
          fileSize: input.buffer.length,
          content: parsed.text,
          sourceType: input.sourceType,
          department: input.department,
          sharedWithDepartments: input.sharedWithDepartments ?? [],
          status,
          reviewedById: status === DocumentStatus.APPROVED ? input.userId : null,
          autoValidationMeta: JSON.parse(JSON.stringify(validation)),
          embeddingModel: provider.model,
          sourceUrl: input.sourceUrl,
          tags: input.tags ?? [],
          pageCount: parsed.pageCount ?? null,
          wordCount: validation.wordCount,
          userId: input.userId,
          orgId: input.orgId,
          ...(documentTeamIds.length
            ? {
                teams: {
                  create: documentTeamIds.map((teamId) => ({
                    team: { connect: { id: teamId } },
                  })),
                },
              }
            : {}),
        },
      });

      await tx.chunk.createMany({
        data: chunks.map((c) => ({
          content: c.content,
          chunkIndex: c.chunkIndex,
          embedding: vectors[c.chunkIndex],
          documentId: doc.id,
          metadata: {
            source: input.filename,
            heading: c.metadata.heading,
            page: c.metadata.page,
            pageEnd: c.metadata.pageEnd,
            length: c.content.length,
          },
        })),
      });

      await tx.activity.create({
        data: {
          type: "DOCUMENT_UPLOADED",
          userId: input.userId,
          orgId: input.orgId,
          details: {
            documentId: doc.id,
            documentTitle: doc.title,
            chunkCount: chunks.length,
            status,
            department: input.department,
            qualityScore: validation.qualityScore,
            embeddingModel: provider.model,
          },
        },
      });

      return doc;
    },
    { timeout: 30_000 },
  );

  return {
    id: document.id,
    title: document.title,
    status,
    chunkCount: chunks.length,
    qualityScore: validation.qualityScore,
    warnings: validation.warnings,
    sensitiveDataDetected: validation.sensitiveDataDetected,
    embeddingModel: provider.model,
    pageCount: parsed.pageCount ?? null,
    wordCount: validation.wordCount,
  };
}

/** Re-embeds every chunk of a document with the currently active provider. */
export async function reindexDocument(documentId: string, orgId: string): Promise<number> {
  const doc = await prisma.document.findFirst({
    where: { id: documentId, orgId },
    select: { id: true, chunks: { select: { id: true, content: true }, orderBy: { chunkIndex: "asc" } } },
  });
  if (!doc) throw new IngestionError("Document not found", 404);
  if (doc.chunks.length === 0) {
    await prisma.document.update({ where: { id: doc.id }, data: { embeddingModel: getEmbeddingProvider().model } });
    return 0;
  }

  const provider = getEmbeddingProvider();
  const vectors = await embedTexts(doc.chunks.map((c) => c.content));

  await prisma.$transaction(
    async (tx) => {
      for (let i = 0; i < doc.chunks.length; i++) {
        await tx.chunk.update({
          where: { id: doc.chunks[i].id },
          data: { embedding: vectors[i] },
        });
      }
      await tx.document.update({
        where: { id: doc.id },
        data: { embeddingModel: provider.model },
      });
    },
    { timeout: 120_000 },
  );

  return doc.chunks.length;
}
