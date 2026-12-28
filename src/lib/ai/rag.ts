// App-level retrieval: wires the production retrieval core to Prisma, the embedding
// provider and the pgvector engine, and shapes results as citations.
// The retrieval logic itself lives in ./retrieval-core.ts (dependency-free, testable).
import prisma from "../prisma";
import type { Prisma, PrismaClient } from "../../generated/prisma/client";
import { ensureVectorEngine, type VectorEngineInfo } from "../db/vector-engine";
import type { SqlExecutor } from "../db/sql";
import { hybridRetrieve, departmentsFor, type FusedHit, type ChunkRow } from "./retrieval-core";
import { embedText, getEmbeddingProvider } from "./embeddings";
import { STOPWORDS } from "./local-embeddings";
import type { Citation } from "../types";
import type { SessionUser } from "../api";

export function prismaExecutor(client: Prisma.TransactionClient | PrismaClient): SqlExecutor {
  return {
    async query<T>(text: string, params: unknown[] = []) {
      return client.$queryRawUnsafe<T[]>(text, ...params);
    },
    async exec(text: string, params: unknown[] = []) {
      await client.$executeRawUnsafe(text, ...params);
    },
    async transaction<T>(fn: (tx: SqlExecutor) => Promise<T>) {
      return client.$transaction((tx) => fn(prismaExecutor(tx)));
    },
  };
}

/** Current vector engine status (cached ~60s) for settings + analytics screens. */
export async function getVectorEngineStatus(force = false): Promise<VectorEngineInfo> {
  return ensureVectorEngine(prismaExecutor(prisma), force);
}

type RetrievalUser = Pick<SessionUser, "role" | "department"> & { orgId: string; id: string };

/**
 * Hybrid retrieval of approved organizational memory the user is allowed to read.
 */
export async function retrieveContext(query: string, user: RetrievalUser, limit = 10): Promise<Citation[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const provider = getEmbeddingProvider();
  const exec = prismaExecutor(prisma);
  const engine = await ensureVectorEngine(exec);
  
  // Get user's team IDs for team-based access control
  const userTeams = await prisma.team.findMany({
    where: { orgId: user.orgId, status: "APPROVED", OR: [{ managerId: user.id }, { members: { some: { userId: user.id } } }] },
    select: { id: true },
  });
  const teamIds = userTeams.map((team) => team.id);
  
  const scope = {
    orgId: user.orgId,
    departments: departmentsFor(user.role, user.department),
    teamIds: user.role === "ADMIN" ? null : teamIds,
    userId: user.id,
    model: provider.model,
  };

  const { hits, chunks } = await hybridRetrieve(exec, { query: trimmed, scope, engine, embed: embedText, limit });

  const bestKeyword = hits.reduce((best, h) => Math.max(best, h.keywordScore ?? 0), 0);
  const hitById = new Map(hits.map((h) => [h.id, h]));

  const allCitations = chunks.flatMap((row) => {
    const hit = hitById.get(row.id);
    if (!hit) return [];
    return [toCitation(row, hit, bestKeyword)];
  });

  // Lexical hits match query terms. Vector-only hits need stronger similarity
  // before being trusted as evidence.
  const vectorOnlyThreshold = provider.provider === "openai" ? 0.3 : 0.16;
  return allCitations.filter((c) => {
    const hit = hitById.get(c.chunkId);
    return Boolean(hit && (hit.keywordScore !== null || (hit.vectorScore !== null && hit.vectorScore >= vectorOnlyThreshold)));
  });
}

function toCitation(row: ChunkRow, hit: FusedHit, bestKeyword: number): Citation {
  const matchType: Citation["matchType"] =
    hit.vectorScore !== null && hit.keywordScore !== null
      ? "hybrid"
      : hit.vectorScore !== null
        ? "vector"
        : "keyword";
  // Keyword-only hits carry a relative relevance (0.3–0.8) for display purposes.
  const similarity =
    hit.vectorScore !== null
      ? Math.max(0, Math.min(1, hit.vectorScore))
      : 0.3 + 0.5 * (bestKeyword > 0 ? (hit.keywordScore ?? 0) / bestKeyword : 0);

  const metadata = row.metadata ?? {};
  return {
    chunkId: row.id,
    documentId: row.documentId,
    documentTitle: row.title,
    chunkIndex: row.chunkIndex,
    content: row.content,
    similarity,
    matchType,
    authorName: row.authorName || row.authorEmail || "Unknown Member",
    createdAt: new Date(row.createdAt).toISOString(),
    department: row.department as Citation["department"],
    page: metadata.page,
    heading: metadata.heading,
  };
}

// ── Answering ──────────────────────────────────────────────────────────────────

/** Formats citations into the numbered context block for the system prompt. */
export function formatContext(citations: Citation[]): string {
  if (citations.length === 0) {
    return "(No relevant organizational documents were found for this question.)";
  }
  return citations
    .map(
      (c, i) =>
        `[${i + 1}] Document: ${c.documentTitle} | Author: ${c.authorName} | Uploaded: ${new Date(
          c.createdAt,
        ).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}${
          c.page ? ` | Page: ${c.page}` : ""
        }${c.heading ? ` | Section: ${c.heading}` : ""}\n${c.content}`,
    )
    .join("\n\n---\n\n");
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
}

/** Lightweight stem so "travelling" matches "travel" and "vacation" matches "vacations". */
function stem(token: string): string {
  return token.replace(/(ings?|ies|ied|ed|es|s)$/, (suffix) => (suffix === "ies" || suffix === "ied" ? "y" : ""));
}

function expandQueryTerms(rawTerms: string[]): Set<string> {
  // Only normalize morphology here. Meaning-level matching belongs to the
  // embedding model, not a manually maintained domain synonym dictionary.
  return new Set(rawTerms.map(stem));
}

function scoreTokens(text: string, queryTerms: Set<string>, rawQueryTerms: string[]): number {
  const tokens = new Set(tokenize(text).map(stem));
  let score = 0;
  for (const term of queryTerms) {
    if (tokens.has(term)) {
      score += rawQueryTerms.some((r) => stem(r) === term) ? 1.6 : 0.5;
    } else if ([...tokens].some((t) => t.startsWith(term) || term.startsWith(t))) {
      score += 0.45;
    }
  }
  return score;
}

const NO_ANSWER = "I couldn't find this in the uploaded documents.";

/**
 * Reject generated answers that do not cite retrieved passages or whose cited
 * passages do not contain enough of the answer's factual terms. Rejected
 * generations fall back to verbatim document excerpts in the chat route.
 */
export function isGroundedAnswer(answer: string, citations: Citation[]): boolean {
  const trimmed = answer.trim();
  if (trimmed === NO_ANSWER) return true;
  if (!trimmed || citations.length === 0) return false;

  const claims = trimmed
    .split(/(?<=[.!?])\s+|\n+/)
    .map((claim) => claim.replace(/^[-*•]\s*/, "").trim())
    .filter(Boolean);
  if (claims.length === 0) return false;

  return claims.every((claim) => {
    const references = [...claim.matchAll(/\[(\d+)\]/g)].map((match) => Number(match[1]) - 1);
    if (references.length === 0 || references.some((index) => index < 0 || index >= citations.length)) return false;

    const claimText = claim.replace(/\[\d+\]/g, "").replace(/^\s*\d+[.)]\s*/, "");
    const claimTerms = [...new Set(tokenize(claimText).map(stem).filter((term) => !STOPWORDS.has(term)))];
    const claimNumbers = [...claimText.matchAll(/\b\d+(?:\.\d+)?%?\b/g)].map((match) => match[0].toLowerCase());
    if (claimTerms.length === 0 && claimNumbers.length === 0) return false;

    const citedText = references.map((index) => citations[index].content).join(" ");
    const sourceTerms = new Set(tokenize(citedText).map(stem));
    const matchingTerms = claimTerms.filter((term) => sourceTerms.has(term)).length;
    const requiredMatches = claimTerms.length <= 3 ? claimTerms.length : Math.max(2, Math.ceil(claimTerms.length * 0.3));
    const sourceNumbers = new Set([...citedText.matchAll(/\b\d+(?:\.\d+)?%?\b/g)].map((match) => match[0].toLowerCase()));

    return matchingTerms >= requiredMatches && claimNumbers.every((number) => sourceNumbers.has(number));
  });
}

/** Split a multi-sentence prose paragraph into sentences while protecting abbreviations like e.g., Ph.D., B.Tech. */
function splitIntoUnits(line: string): string[] {
  const trimmed = line.trim();
  if (trimmed.length <= 90 || /^[-*•\d]+[.)]?\s/.test(trimmed)) {
    return [trimmed];
  }
  const placeholder = "\u0000";
  const protectedText = trimmed
    .replace(/\b(e\.g|i\.e|etc|vs|Dr|Mr|Mrs|Ms|Prof|No|Sec|Fig|B\.Tech|M\.Tech|Ph\.D|U\.G\.C)\./gi, `$1${placeholder}`)
    .replace(/(\d+)\.(?=\d)/g, `$1${placeholder}`);
  return protectedText
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/)
    .map((s) => s.replaceAll(placeholder, ".").trim())
    .filter((s) => s.length >= 12);
}

/** Strip inline chunk-tag prefixes and trailing corpus disclaimers from extracted lines. */
function cleanExtractedSentence(text: string): string {
  return text
    .replace(/^[-*•]\s+/, "")
    // Strip "2. Section Title Chunk ID: XXX Tags: a, b, c " prefixes glued onto PDF lines
    .replace(/^(?:\d+\.\s+)?[A-Za-z0-9 &,/()-]{2,60}?\s*Chunk ID:\s*[A-Za-z0-9_-]+\s+Tags:(?:\s*[A-Za-z0-9_-]+,)*\s*[A-Za-z0-9_-]+/i, "")
    .replace(/\bChunk ID:\s*[A-Za-z0-9_-]+\s+Tags:(?:\s*[A-Za-z0-9_-]+,)*\s*[A-Za-z0-9_-]+/gi, "")
    // Strip trailing corpus-disclaimer boilerplate
    .replace(/\s*Important:\s*This is a curated starter corpus[\s\S]*$/i, "")
    .replace(/\s*Purpose\s+Knowledge corpus[\s\S]*$/i, "")
    .trim();
}

/** Detect meta/FAQ/RAG-instructional boilerplate that should not be returned as the primary answer. */
function isMetaBoilerplate(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    /\bsample question-answer\b/i.test(text) ||
    /\bimportant rag rule:/i.test(text) ||
    /\brecommended (ingestion|answer policy)\b/i.test(text) ||
    /\bbefore deploying the chatbot\b/i.test(text) ||
    /\bsource register and reliability\b/i.test(text) ||
    /\bthis is a curated starter corpus\b/i.test(text) ||
    /^[-*•]?\s*\d*\s*(q|a):\s+/i.test(text.trim()) ||
    /\bq:\s+[^?]+\?\s*a:\s+/i.test(text) ||
    lower.includes("structured reference document for retrieval-augmented") ||
    lower.includes("rag-ready institutional knowledge base")
  );
}

interface ExtractedLine {
  raw: string;
  clean: string;
  citationIndex: number;
  lineIndex: number;
  isNumbered: boolean;
  isBullet: boolean;
  isMeta: boolean;
  score: number;
}

const QUERY_FILLER = new Set([
  "available", "tell", "give", "list", "show", "explain", "describe",
  "details", "detail", "information", "info", "please", "know", "mention",
  "provide", "getting", "present", "need", "want", "find",
]);

type QueryIntent = "summary" | "list" | "procedure" | "person" | "quant" | "explain" | "fact";

function detectQueryIntent(query: string): QueryIntent {
  const q = query.trim().toLowerCase();
  if (/\b(summar|overview|takeaway|gist|tldr|about\s+(this|the)\s+(doc|file|pdf|policy|report))\b/.test(q)) {
    return "summary";
  }
  if (/^(who|whom)\b|\b(contact|reach out|escalate to|responsible|owner|head of)\b/.test(q)) {
    return "person";
  }
  if (/^(how\s+(many|much|long|often)|when|what\s+year|what\s+date)\b|\b(limit|fee|cost|sla|days|hours|mins|percent|per\s+diem|established|founded)\b/.test(q)) {
    return "quant";
  }
  if (/^(how\s+(do|to|can|should)|steps\s+to)\b|\b(process|procedure|protocol|workflow)\b/.test(q)) {
    return "procedure";
  }
  if (/^(list|name|what\s+are\s+the|which\s+are)\b|\b(types|categories|branches|options|rules|requirements|features|benefits|advantages)\b/.test(q)) {
    return "list";
  }
  if (/^(why|explain|describe|elaborate|compare|difference)\b/.test(q)) {
    return "explain";
  }
  return "fact";
}

function intentBonus(clean: string, intent: QueryIntent): number {
  if (intent === "person") {
    const hasEmailOrTitle = /@|:\s*\*?\*?[A-Z][a-z]+\s+[A-Z][a-z]+|\b(director|counsel|officer|engineer|architect|manager|lead|cto|cfo|hr)\b/i.test(clean);
    return hasEmailOrTitle ? 1.2 : 0;
  }
  if (intent === "quant") {
    const hasNumber = /\b\d+(?:\.\d+)?%?\b|\$\d+|<|>/.test(clean);
    return hasNumber ? 1.0 : 0;
  }
  if (intent === "procedure") {
    const hasStep = /^\d+\.\s+|\b(must|first|then|next|require|step|approve|submit|rotate)\b/i.test(clean);
    return hasStep ? 0.6 : 0;
  }
  if (intent === "list") {
    const hasList = /,|;|\band\b/.test(clean);
    return hasList ? 0.4 : 0;
  }
  return 0;
}

/**
 * Flexible local RAG synthesizer used when no external LLM key is configured.
 * Adapts to question intent (summary, list, procedure, person, quantitative,
 * explanation, or direct fact) across any PDF, DOCX, or text document.
 */
export function composeExtractiveAnswer(query: string, citations: Citation[]): string {
  if (citations.length === 0) return NO_ANSWER;

  const intent = detectQueryIntent(query);
  const allTokens = tokenize(query).filter((t) => !STOPWORDS.has(t));
  const specificTokens = allTokens.filter((t) => !QUERY_FILLER.has(t));
  const rawQueryTerms = specificTokens.length > 0 ? specificTokens : allTokens;
  const queryTerms = expandQueryTerms(rawQueryTerms);

  const allLines: ExtractedLine[] = [];

  citations.forEach((citation, citationIndex) => {
    const contextText = `${citation.documentTitle} ${citation.heading ?? ""}`;
    const headingBonus = scoreTokens(contextText, queryTerms, rawQueryTerms) * 0.9;
    const rawLines = citation.content
      .split(/\n+/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 4 && !/^#{1,4}\s+/.test(l))
      .filter((l, idx) => !(idx === 0 && citation.heading && l.toLowerCase() === citation.heading.toLowerCase()));

    const units = rawLines.flatMap(splitIntoUnits);

    units.forEach((raw, lineIndex) => {
      const isNumbered = /^\d+\.\s+/.test(raw);
      const isBullet = /^[-*•]\s+/.test(raw);
      const isMeta = isMetaBoilerplate(raw);
      const clean = cleanExtractedSentence(raw);
      if (clean.length < 8) return;
      const lineOverlap = scoreTokens(clean, queryTerms, rawQueryTerms);
      // Exact query-term match count across line + section heading + document title
      const combinedTokens = new Set(tokenize(`${clean} ${contextText}`).map(stem));
      const exactMatches = rawQueryTerms.filter((t) => combinedTokens.has(stem(t))).length;
      const rankPrior = Math.max(0, 0.8 - citationIndex * 0.2);
      const iBonus = intentBonus(clean, intent);

      let score =
        lineOverlap > 0
          ? lineOverlap + exactMatches * 0.8 + headingBonus + rankPrior + iBonus
          : headingBonus > 1.0
            ? headingBonus + exactMatches * 0.6 + rankPrior + iBonus
            : 0;

      if (isMeta && score > 0) score *= 0.2;

      allLines.push({ raw, clean, citationIndex, lineIndex, isNumbered, isBullet, isMeta, score });
    });
  });

  // Summary / overview intent: synthesize key factual sentences across top retrieved sections
  if (intent === "summary") {
    const factual = allLines.filter((l) => l.score > 0 && !l.isMeta && l.clean.length >= 25);
    const pool = factual.length > 0 ? factual : allLines.filter((l) => l.clean.length >= 25);
    const picked: ExtractedLine[] = [];
    const seenCitations = new Set<number>();

    for (const line of pool) {
      if (!seenCitations.has(line.citationIndex)) {
        picked.push(line);
        seenCitations.add(line.citationIndex);
      }
      if (picked.length >= 4) break;
    }
    for (const line of pool) {
      if (picked.length >= 4) break;
      if (!picked.includes(line)) picked.push(line);
    }
    if (picked.length > 0) {
      return picked.map((s) => `- ${s.clean} [${s.citationIndex + 1}]`).join("\n");
    }
  }

  const nonMetaRanked = allLines
    .filter((l) => l.score > 0 && !l.isMeta)
    .sort((a, b) => b.score - a.score || a.citationIndex - b.citationIndex || a.lineIndex - b.lineIndex);

  const ranked =
    nonMetaRanked.length > 0
      ? nonMetaRanked
      : allLines
          .filter((l) => l.score > 0)
          .sort((a, b) => b.score - a.score || a.citationIndex - b.citationIndex || a.lineIndex - b.lineIndex);

  if (ranked.length === 0) {
    return NO_ANSWER;
  }

  const topLine = ranked[0];
  let selected: ExtractedLine[];

  if (topLine.isNumbered) {
    selected = allLines.filter((l) => l.citationIndex === topLine.citationIndex && l.isNumbered);
  } else if (
    topLine.clean.endsWith(":") &&
    allLines.some(
      (l) => l.citationIndex === topLine.citationIndex && l.lineIndex === topLine.lineIndex + 1 && (l.isNumbered || l.isBullet),
    )
  ) {
    // When a list header (e.g. "Hotfix Deployment Steps:") is the top match, return its list items.
    const following: ExtractedLine[] = [];
    for (const l of allLines) {
      if (l.citationIndex === topLine.citationIndex && l.lineIndex > topLine.lineIndex) {
        if (l.isNumbered || l.isBullet) following.push(l);
        else break;
      }
    }
    selected = following.length > 0 ? following : [topLine];
  } else if (intent === "explain" || intent === "list" || intent === "procedure") {
    const threshold = Math.max(topLine.score * 0.72, 1.3);
    selected = ranked
      .filter((l) => l.score >= threshold)
      .slice(0, 4)
      .sort((a, b) => a.citationIndex - b.citationIndex || a.lineIndex - b.lineIndex);

    // For explanations, include the immediate following sentence in the same chunk for coherence
    if (intent === "explain" && selected.length === 1) {
      const next = allLines.find(
        (l) =>
          l.citationIndex === selected[0].citationIndex &&
          l.lineIndex === selected[0].lineIndex + 1 &&
          !l.isMeta,
      );
      if (next) selected.push(next);
    }
  } else {
    // Tight precision for direct factual / who / when / how-much questions
    const threshold = Math.max(topLine.score * 0.88, 1.5);
    selected = ranked
      .filter((l) => l.score >= threshold)
      .slice(0, 3)
      .sort((a, b) => a.citationIndex - b.citationIndex || a.lineIndex - b.lineIndex);
  }

  if (selected.length === 1 && !selected[0].isNumbered) {
    return `${selected[0].clean} [${selected[0].citationIndex + 1}]`;
  }

  return selected
    .map((s) => (s.isNumbered ? `${s.clean} [${s.citationIndex + 1}]` : `- ${s.clean} [${s.citationIndex + 1}]`))
    .join("\n");
}
