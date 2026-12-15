// Retrieval core — dependency-free (no Prisma, no Next) so scripts and tests can run
// the exact production retrieval logic against any SQL executor.
//
// Hybrid retrieval, fused with Reciprocal Rank Fusion (RRF):
//   • vector leg  — cosine similarity between the query embedding and chunk embeddings.
//                   Executed by PostgreSQL + pgvector when the extension is available,
//                   otherwise scored in-process over the organisation's candidates.
//                   Only documents embedded with the ACTIVE model participate, so two
//                   incompatible vector spaces are never compared.
//   • keyword leg — PostgreSQL full-text search with prefix matching (ts_rank_cd),
//                   boosted by a title match. Model independent: documents awaiting
//                   re-index stay findable by keyword.
//
// Access control is applied inside both SQL queries: organization, approval status and
// (for non-admins) department scoping. A chunk can never be returned to a user who
// could not open its source document.
import type { SqlExecutor } from "../db/sql";
import { vectorSearch, type VectorEngineInfo } from "../db/vector-engine";
import { cosineSimilarity, STOPWORDS } from "./local-embeddings";
import { buildTeamAccessWhere } from "./team-access-sql";

export interface RetrievalScope {
  orgId: string;
  /** Departments the caller may read; null = unrestricted (admin/manager). */
  departments: string[] | null;
  /** Team IDs the caller belongs to; null = unrestricted (admin/manager). */
  teamIds: string[] | null;
  /** User ID for checking document ownership */
  userId: string;
  /** Active embedding model id — gates the vector leg. */
  model: string;
}

export interface LegHit {
  id: string;
  score: number;
}

export interface FusedHit {
  id: string;
  /** Reciprocal-rank-fusion score */
  rrf: number;
  /** Cosine similarity when the chunk appeared in the vector leg. */
  vectorScore: number | null;
  /** Keyword rank score when the chunk appeared in the keyword leg. */
  keywordScore: number | null;
}

export interface ChunkRow {
  id: string;
  content: string;
  chunkIndex: number;
  metadata: { page?: number; pageEnd?: number; heading?: string } | null;
  documentId: string;
  title: string;
  department: string;
  createdAt: Date | string;
  authorName: string | null;
  authorEmail: string | null;
}

const RRF_K = 60;
const MAX_IN_PROCESS_CANDIDATES = 20000;

const QUERY_FILLER = new Set([
  "available", "avail", "tell", "give", "list", "show", "explain", "describe",
  "details", "detail", "information", "info", "please", "know", "mention",
  "provide", "getting", "present", "need", "want", "find",
]);

/** Department sharing is explicit; non-admins see only documents shared with their department. */
export function departmentsFor(role: string, department: string): string[] | null {
  return role === "ADMIN" ? null : [department];
}

/** Builds an OR-of-prefix-terms tsquery: `'credenti':* | 'databas':*` (none → null). */
export function buildTsQuery(query: string): string | null {
  const rawTerms = [
    ...new Set(
      query
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 2 && !STOPWORDS.has(t)),
    ),
  ];
  const specific = rawTerms.filter((t) => !QUERY_FILLER.has(t));
  const base = (specific.length > 0 ? specific : rawTerms).slice(0, 10);
  if (base.length === 0) return null;

  // Keep lexical search grounded in the user's actual words. Semantic matching is
  // handled by the embedding leg; curated synonym lists make this brittle and
  // silently bias retrieval toward whichever domain terms were hard-coded here.
  return base.slice(0, 10).map((t) => `'${t}':*`).join(" | ");
}

/** Full-text leg. Returns at most `limit` chunk ids ranked by cover density + heading + title match. */
export async function keywordSearch(
  exec: SqlExecutor,
  tsquery: string,
  scope: RetrievalScope,
  limit: number,
): Promise<LegHit[]> {
  const access = buildTeamAccessWhere(scope, 4);
  const params: unknown[] = [scope.orgId, tsquery, limit, ...access.params];

  const rows = await exec.query<{ id: string; score: number }>(
    `
    SELECT c.id,
           ts_rank_cd(c.tsv, q.tsq, 32)
             + 0.5 * ts_rank_cd(to_tsvector('pg_catalog.english', COALESCE(c.metadata->>'heading', '')), q.tsq, 32)
             + 0.75 * ts_rank_cd(to_tsvector('pg_catalog.english', d.title), q.tsq, 32) AS score
    FROM "Chunk" c
    JOIN "Document" d ON d.id = c."documentId"
    CROSS JOIN (SELECT to_tsquery('pg_catalog.english', $2)) AS q(tsq)
    WHERE d."orgId" = $1
      AND d.status = 'APPROVED'
      AND (
        c.tsv @@ q.tsq
        OR to_tsvector('pg_catalog.english', d.title || ' ' || COALESCE(c.metadata->>'heading', '')) @@ q.tsq
      )
      ${access.sql}
    ORDER BY score DESC, c.id ASC
    LIMIT $3`,
    params,
  );
  return rows.map((r) => ({ id: r.id, score: Number(r.score) }));
}

/** Cosine leg without pgvector: exact scoring in the app process. */
export async function vectorSearchInProcess(
  exec: SqlExecutor,
  queryVector: number[],
  scope: RetrievalScope,
  limit: number,
): Promise<LegHit[]> {
  const access = buildTeamAccessWhere(scope, 3);
  const params: unknown[] = [scope.orgId, scope.model, ...access.params, MAX_IN_PROCESS_CANDIDATES];
  const limitParamIdx = params.length;

  const rows = await exec.query<{ id: string; embedding: number[] }>(
    `
    SELECT c.id, c.embedding
    FROM "Chunk" c
    JOIN "Document" d ON d.id = c."documentId"
    WHERE d."orgId" = $1
      AND d.status = 'APPROVED'
      AND d."embeddingModel" = $2
      ${access.sql}
    ORDER BY c."createdAt" DESC
    LIMIT $${limitParamIdx}`,
    params,
  );

  return rows
    .map((row) => ({
      id: row.id,
      score: Array.isArray(row.embedding) ? cosineSimilarity(queryVector, row.embedding) : 0,
    }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Cosine leg: pgvector in-database when available, exact in-process otherwise. */
export async function vectorLeg(
  exec: SqlExecutor,
  queryVector: number[],
  scope: RetrievalScope,
  limit: number,
  engine: VectorEngineInfo,
): Promise<LegHit[]> {
  if (engine.pgvector) return vectorSearch(exec, { vector: queryVector, ...scope, limit, engine });
  return vectorSearchInProcess(exec, queryVector, scope, limit);
}

/** Reciprocal Rank Fusion of the keyword and vector rankings. */
export function fuseRrf(keyword: LegHit[], vector: LegHit[] | null, limit: number): FusedHit[] {
  const fused = new Map<string, FusedHit>();

  const add = (hit: LegHit, rank: number, leg: "vector" | "keyword") => {
    const entry = fused.get(hit.id) ?? { id: hit.id, rrf: 0, vectorScore: null, keywordScore: null };
    entry.rrf += 1 / (RRF_K + rank);
    if (leg === "vector") entry.vectorScore = hit.score;
    else entry.keywordScore = hit.score;
    fused.set(hit.id, entry);
  };

  // Drop keyword rows that are far weaker than the best keyword hit (single-term noise).
  const bestKeyword = keyword[0]?.score ?? 0;
  keyword
    .filter((hit, index) => index < limit * 3 && hit.score >= bestKeyword * 0.2)
    .forEach((hit, rank) => add(hit, rank, "keyword"));

  (vector ?? []).slice(0, limit * 3).forEach((hit, rank) => add(hit, rank, "vector"));

  return [...fused.values()].sort((a, b) => b.rrf - a.rrf).slice(0, limit);
}

/** Loads chunk text + provenance for the fused ids (ordered as given). */
export async function fetchChunks(exec: SqlExecutor, ids: string[]): Promise<ChunkRow[]> {
  if (ids.length === 0) return [];
  const rows = await exec.query<ChunkRow>(
    `
    SELECT c.id, c.content, c."chunkIndex", c.metadata,
           d.id AS "documentId", d.title, d.department, d."createdAt",
           u.name AS "authorName", u.email AS "authorEmail"
    FROM "Chunk" c
    JOIN "Document" d ON d.id = c."documentId"
    LEFT JOIN "User" u ON u.id = d."userId"
    WHERE c.id = ANY($1::text[])`,
    [ids],
  );
  const order = new Map(ids.map((id, index) => [id, index]));
  return rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

export interface HybridInput {
  query: string;
  scope: RetrievalScope;
  engine: VectorEngineInfo;
  embed: (text: string) => Promise<number[]> | number[];
  limit: number;
}

/**
 * Full production retrieval: both legs in parallel, fused, hydrated. Each leg fails
 * soft (logged, treated as empty) so a broken index never takes chat down.
 */
export async function hybridRetrieve(
  exec: SqlExecutor,
  input: HybridInput,
): Promise<{ hits: FusedHit[]; chunks: ChunkRow[]; legs: { keyword: number; vector: number } }> {
  const depth = Math.max(12, input.limit * 4);
  const tsquery = buildTsQuery(input.query);

  const [keyword, vector] = await Promise.all([
    tsquery
      ? keywordSearch(exec, tsquery, input.scope, depth).catch((error) => {
          console.error("Keyword leg failed:", error);
          return [] as LegHit[];
        })
      : Promise.resolve([] as LegHit[]),
    (async () => {
      try {
        const vector = await input.embed(input.query);
        return await vectorLeg(exec, vector, input.scope, depth, input.engine);
      } catch (error) {
        console.error("Vector leg failed:", error);
        return [] as LegHit[];
      }
    })(),
  ]);

  const hits = fuseRrf(keyword, vector, Math.max(input.limit * 3, 18));
  const chunks = await fetchChunks(exec, hits.map((h) => h.id));

  // Re-rank by rare/specific query-term coverage across fetched chunks so a chunk
  // containing the actual topic term (e.g. "branches") outranks chunks that only
  // repeat a ubiquitous entity name (e.g. "cvr").
  const rawTerms = [
    ...new Set(
      input.query
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 2 && !STOPWORDS.has(t) && !QUERY_FILLER.has(t)),
    ),
  ];

  if (rawTerms.length > 0 && chunks.length > 1) {
    const stemLite = (w: string) => w.replace(/(ings?|ies|ied|ed|es|s)$/, (s) => (s === "ies" || s === "ied" ? "y" : ""));
    const expandedGroups = rawTerms.map((t) => [stemLite(t)]);

    // Document frequency across candidate chunks: rarer terms get higher IDF weight
    const chunkTextById = new Map(
      chunks.map((c) => [c.id, `${c.title} ${c.metadata?.heading ?? ""} ${c.content}`.toLowerCase()]),
    );
    const idfWeights = expandedGroups.map((group) => {
      let df = 0;
      for (const txt of chunkTextById.values()) {
        if (group.some((g) => txt.includes(g))) df += 1;
      }
      return Math.log(1 + chunks.length / (df + 0.5));
    });

    const hitById = new Map(hits.map((h) => [h.id, h]));
    const rescored = chunks.map((c) => {
      const txt = chunkTextById.get(c.id) ?? "";
      let coverageScore = 0;
      expandedGroups.forEach((group, idx) => {
        if (group.some((g) => txt.includes(g))) coverageScore += idfWeights[idx];
      });
      const baseRrf = hitById.get(c.id)?.rrf ?? 0;
      return { c, hit: hitById.get(c.id)!, total: baseRrf + coverageScore * 0.025 };
    });

    rescored.sort((a, b) => b.total - a.total);
    const top = rescored.slice(0, input.limit);
    return {
      hits: top.map((x) => x.hit),
      chunks: top.map((x) => x.c),
      legs: { keyword: keyword.length, vector: vector.length },
    };
  }

  const limitedHits = hits.slice(0, input.limit);
  const limitedIds = new Set(limitedHits.map((h) => h.id));
  return {
    hits: limitedHits,
    chunks: chunks.filter((c) => limitedIds.has(c.id)),
    legs: { keyword: keyword.length, vector: vector.length },
  };
}
