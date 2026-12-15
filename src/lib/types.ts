// Shared types used across the MEMORA app (server + client).
import type { Department, DocumentStatus, SourceType } from "../generated/prisma/enums";

/** A retrieved chunk with its provenance — the atom of MEMORA retrieval. */
export interface Citation {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  content: string;
  /** 0..1 relevance used for display; vector cosine when available, else normalised keyword rank. */
  similarity: number;
  matchType: "vector" | "keyword" | "hybrid";
  authorName: string;
  createdAt: string;
  department: Department;
  page?: number;
  heading?: string;
}

/** Slimmed citation sent to the browser inside chat message metadata. */
export type ChatSource = Omit<Citation, "content">;

/** Metadata carried on every assistant chat UIMessage. */
export interface MemoraMessageMetadata {
  conversationId?: string;
  sources?: ChatSource[];
  answerMode?: "gpt-4o" | "extractive";
  /** Retrieval time in ms. */
  retrievalMs?: number;
  /** Total time from request to final token in ms. */
  latencyMs?: number;
  model?: string;
}

export type MemoraUIMessage = import("ai").UIMessage<MemoraMessageMetadata>;

/** One pipeline finding from the automated document validator. */
export interface ValidationResult {
  qualityScore: number; // 0 - 100
  sensitiveDataDetected: boolean;
  warnings: string[];
  autoApproved: boolean;
  wordCount: number;
  readability: "POOR" | "MODERATE" | "HIGH";
}

export interface DocumentListItem {
  id: string;
  title: string;
  sourceType: SourceType;
  status: DocumentStatus;
  department: Department;
  tags: string[];
  wordCount: number | null;
  chunkCount: number;
  embeddingModel: string | null;
  createdAt: string;
  uploadedBy: { name: string | null; email: string } | null;
}

export interface VectorEngineStatus {
  /** pgvector extension installed on the server */
  pgvector: boolean;
  /** HNSW index over (embedding::vector(1536)) created */
  hnswIndex: boolean;
  /** how similarity search currently executes */
  mode: "pgvector-index" | "pgvector-exact" | "in-process";
}
