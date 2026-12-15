// pgvector engine detection + vector similarity search.
//
// Chunk embeddings live in a native DOUBLE PRECISION[] column. pgvector can index such
// a column through an expression index over the cast (its documented "higher precision"
// pattern):
//
//   CREATE INDEX ON "Chunk" USING hnsw ((embedding::vector(1536)) vector_cosine_ops)
//
// so the same schema works with or without the extension. When pgvector is present we
// enable it, create the index, and run cosine nearest-neighbour search inside PostgreSQL;
// otherwise callers fall back to exact in-process scoring (see src/lib/ai/retrieval-core.ts).
import type { SqlExecutor } from "./sql";
import { EMBED_DIMS } from "../ai/config";
import { buildTeamAccessWhere } from "../ai/team-access-sql";

export type VectorMode = "pgvector-index" | "pgvector-exact" | "in-process";

export interface VectorEngineInfo {
  /** pgvector extension enabled in this database */
  pgvector: boolean;
  version: string | null;
  /** HNSW expression index exists */
  hnswIndex: boolean;
  mode: VectorMode;
}

export const HNSW_INDEX_NAME = "Chunk_embedding_hnsw";
const CACHE_TTL_MS = 60_000;
let cache: { at: number; info: VectorEngineInfo } | null = null;

export function resetVectorEngineCache() {
  cache = null;
}

/** Compares dotted versions ("0.8.2" >= "0.8.0"). */
export function versionAtLeast(version: string | null | undefined, minimum: string): boolean {
  if (!version) return false;
  const a = version.split(".").map(Number);
  const b = minimum.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return true;
}

/** Iterative scans (pgvector >= 0.8.0) keep returning rows until filtered limits are met. */
export function supportsIterativeScan(version: string | null | undefined): boolean {
  return versionAtLeast(version, "0.8.0");
}

export function createIndexSql(concurrently: boolean): string {
  return (
    `CREATE INDEX ${concurrently ? "CONCURRENTLY " : ""}IF NOT EXISTS "${HNSW_INDEX_NAME}" ` +
    `ON "Chunk" USING hnsw ((embedding::vector(${EMBED_DIMS})) vector_cosine_ops)`
  );
}

async function readInstalledVersion(exec: SqlExecutor): Promise<string | null> {
  const rows = await exec.query<{ extversion: string }>(
    `SELECT extversion FROM pg_extension WHERE extname = 'vector'`,
  );
  return rows[0]?.extversion ?? null;
}

/**
 * Detects pgvector and makes sure the HNSW index exists. Result is cached briefly so
 * queries don't pay the catalog lookups every time. Never throws.
 */
export async function ensureVectorEngine(exec: SqlExecutor, force = false): Promise<VectorEngineInfo> {
  if (!force && cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.info;

  let info: VectorEngineInfo = { pgvector: false, version: null, hnswIndex: false, mode: "in-process" };
  try {
    let version = await readInstalledVersion(exec);

    // The extension's files may be installed on the server without being enabled for
    // this database yet — enable it if the role is allowed to.
    if (!version) {
      const available = await exec.query<{ default_version: string }>(
        `SELECT default_version FROM pg_available_extensions WHERE name = 'vector'`,
      );
      if (available[0]) {
        try {
          await exec.exec(`CREATE EXTENSION IF NOT EXISTS vector`);
          version = await readInstalledVersion(exec);
        } catch {
          // no privilege to create the extension — stay in fallback mode
        }
      }
    }

    let hnswIndex = false;
    if (version) {
      try {
        // CONCURRENTLY avoids blocking uploads while a first-time index is built.
        await exec.exec(createIndexSql(true));
      } catch (error) {
        console.warn("pgvector HNSW index could not be created:", error instanceof Error ? error.message : error);
      }
      const idx = await exec.query<{ ok: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = $1) AS ok`,
        [HNSW_INDEX_NAME],
      );
      hnswIndex = Boolean(idx[0]?.ok);
    }

    info = {
      pgvector: Boolean(version),
      version,
      hnswIndex,
      mode: !version ? "in-process" : hnswIndex ? "pgvector-index" : "pgvector-exact",
    };
  } catch (error) {
    console.error("Vector engine detection failed:", error);
  }

  cache = { at: Date.now(), info };
  return info;
}

export function toVectorLiteral(vector: number[]): string {
  return `[${vector.join(",")}]`;
}

export interface VectorHit {
  id: string;
  /** cosine similarity (1 - cosine distance) */
  score: number;
}

/**
 * Cosine nearest-neighbour search executed by PostgreSQL + pgvector. Access filters
 * (organization, approval, team membership, embedding model) sit inside the query so the
 * planner can apply them during the index scan.
 */
export async function vectorSearch(
  exec: SqlExecutor,
  args: {
    vector: number[];
    orgId: string;
    teamIds: string[] | null;
    departments: string[] | null;
    model: string;
    limit: number;
    engine: VectorEngineInfo;
  },
): Promise<VectorHit[]> {
  const literal = toVectorLiteral(args.vector);
  const access = buildTeamAccessWhere(args, 3);
  const vectorParam = 3 + access.params.length;
  const distance = `c.embedding::vector(${EMBED_DIMS}) <=> $${vectorParam}::vector(${EMBED_DIMS})`;

  return exec.transaction(async (tx) => {
    // Raise the candidate pool so department/org filters still leave enough neighbours;
    // iterative scans (0.8+) continue the scan until LIMIT filtered rows are found.
    await tx.exec(`SET LOCAL hnsw.ef_search = 200`);
    if (supportsIterativeScan(args.engine.version)) {
      await tx.exec(`SET LOCAL hnsw.iterative_scan = relaxed_order`);
    }

    const rows = await tx.query<{ id: string; score: number }>(
      `
      SELECT c.id, 1 - (${distance}) AS score
      FROM "Chunk" c
      JOIN "Document" d ON d.id = c."documentId"
      WHERE d."orgId" = $1
        AND d.status = 'APPROVED'
        AND d."embeddingModel" = $2
        ${access.sql}
      ORDER BY ${distance}
      LIMIT $${vectorParam + 1}`,
      [args.orgId, args.model, ...access.params, literal, args.limit],
    );
    // relaxed_order may return slightly out-of-order rows: re-sort exactly.
    return rows.map((r) => ({ id: r.id, score: Number(r.score) })).sort((a, b) => b.score - a.score);
  });
}
