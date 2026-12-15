#!/usr/bin/env node
// Retrieval evaluation harness — the experimental companion to the paper's Section IV.
//
//   npm run evaluate
//
// Runs a hand-labelled gold set against the seeded demo corpus and reports
// precision@5, recall@5, MRR and latency for three retrieval strategies:
//   1. keyword  — PostgreSQL full-text search (ts_rank), the "lexical" baseline
//   2. vector   — embedding cosine similarity only (no keyword leg, no synthesis)
//   3. hybrid   — the production strategy: both legs fused with Reciprocal Rank Fusion
//
// This measures retrieval quality only (cf. the paper's "embedding search only" row);
// answer synthesis quality additionally depends on the configured LLM.

import fs from "fs";
import pg from "pg";
import { localEmbed, cosineSimilarity } from "../src/lib/ai/local-embeddings.ts";

const ORG_SLUG = "memora-demo";

// query → expected source document (by filename substring)
const GOLD = [
  { query: "How do I request database credentials for a deployment?", expects: "eng_database_deployment_sop" },
  { query: "What is the hotel per diem when travelling to New York?", expects: "fin_travel_expense_guidelines" },
  { query: "How many paid vacation days do employees get?", expects: "hr_remote_work_policy_2026" },
  { query: "What is the response SLA for a Sev-1 outage?", expects: "ops_incident_response_playbook" },
  { query: "Who is the compliance contact for privacy questions?", expects: "legal_data_privacy_compliance" },
  { query: "Can I book business class for an international flight?", expects: "fin_travel_expense_guidelines" },
  { query: "What happens to accounts and data after someone leaves?", expects: "legal_data_privacy_compliance" },
  { query: "Who do I escalate to when the primary on-call engineer is unavailable?", expects: "ops_incident_response_playbook" },
  { query: "Where do I submit receipts for reimbursements?", expects: "hr_remote_work_policy_2026" },
  { query: "What are the production database connection limits?", expects: "eng_database_deployment_sop" },
];

function env(name) {
  if (process.env[name]) return process.env[name];
  const content = fs.readFileSync(".env", "utf8");
  const m = content.match(new RegExp(`^${name}="?([^"\\n]+)"?`, "m"));
  return m?.[1];
}

async function main() {
  const pool = new pg.Pool({ connectionString: env("DATABASE_URL") });

  const org = (await pool.query(`SELECT id FROM "Organization" WHERE slug = $1`, [ORG_SLUG])).rows[0];
  if (!org) {
    console.error(`Organization "${ORG_SLUG}" not found — run \`npm run seed\` first.`);
    process.exit(1);
  }

  const chunks = (
    await pool.query(
      `SELECT c.id, c.content, d.title, d."fileName"
       FROM "Chunk" c
       JOIN "Document" d ON d.id = c."documentId"
       WHERE d."orgId" = $1 AND d.status = 'APPROVED'`,
      [org.id],
    )
  ).rows;

  const docCount = new Set(chunks.map((c) => c.fileName)).size;
  console.log(`Corpus: ${chunks.length} chunks across ${docCount} documents\n`);
  for (const chunk of chunks) chunk.vector = localEmbed(chunk.content);

  const fts = async (query, limit) => {
    const started = performance.now();
    const rows = (
      await pool.query(
        `SELECT c.id, ts_rank(c.tsv, websearch_to_tsquery('pg_catalog.english', $2)) AS score
         FROM "Chunk" c JOIN "Document" d ON d.id = c."documentId"
         WHERE d."orgId" = $1 AND d.status = 'APPROVED'
           AND c.tsv @@ websearch_to_tsquery('pg_catalog.english', $2)
         ORDER BY score DESC LIMIT ${limit}`,
        [org.id, query],
      )
    ).rows;
    return { ranked: rows.map((r) => r.id), ms: performance.now() - started };
  };

  const vec = (query, limit) => {
    const started = performance.now();
    const queryVector = localEmbed(query);
    const ranked = chunks
      .map((c) => ({ id: c.id, score: cosineSimilarity(queryVector, c.vector) }))
      .filter((r) => r.score > 0.01)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((r) => r.id);
    return { ranked, ms: performance.now() - started };
  };

  const hybrid = async (query, limit) => {
    const started = performance.now();
    const depth = Math.max(24, limit * 6);
    const [kw, ve] = await Promise.all([fts(query, depth), Promise.resolve(vec(query, depth))]);
    const scores = new Map();
    for (const list of [kw.ranked, ve.ranked]) {
      list.forEach((id, rank) => scores.set(id, (scores.get(id) ?? 0) + 1 / (60 + rank)));
    }
    const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id);
    return { ranked, ms: performance.now() - started };
  };

  const fileNameById = new Map(chunks.map((c) => [c.id, c.fileName ?? ""]));

  async function evaluate(strategy) {
    let precisionSum = 0;
    let recallSum = 0;
    let mrrSum = 0;
    let latencySum = 0;
    let misses = 0;

    for (const gold of GOLD) {
      const { ranked, ms } = await strategy(gold.query, 5);
      latencySum += ms;

      const isHit = (id) => fileNameById.get(id)?.includes(gold.expects);
      const hits = ranked.filter(isHit).length;
      const totalRelevant = chunks.filter((c) => c.fileName?.includes(gold.expects)).length;

      precisionSum += hits / 5;
      recallSum += totalRelevant > 0 ? hits / Math.min(totalRelevant, 5) : 0;
      const rank = ranked.findIndex(isHit);
      mrrSum += rank === -1 ? 0 : 1 / (rank + 1);
      if (rank === -1) misses += 1;
    }

    const n = GOLD.length;
    return {
      precision: precisionSum / n,
      recall: recallSum / n,
      mrr: mrrSum / n,
      latency: latencySum / n,
      misses,
    };
  }

  // wrap async strategies uniformly
  const rows = {
    "Keyword (lexical) search": await evaluate(fts),
    "Embedding search only": await evaluate(vec),
    "MEMORA hybrid (RRF fusion)": await evaluate(hybrid),
  };

  console.table(
    Object.fromEntries(
      Object.entries(rows).map(([k, v]) => [
        k,
        {
          "Precision@5": v.precision.toFixed(2),
          "Recall@5": v.recall.toFixed(2),
          MRR: v.mrr.toFixed(2),
          "Avg ms": Math.round(v.latency),
          "Total misses": v.misses,
        },
      ]),
    ),
  );

  console.log("Interpretation:");
  console.log("  • keyword-only: fast, brittle to vocabulary mismatch");
  console.log("  • vector-only: robust to rewording, misses exact identifiers");
  console.log("  • hybrid (production): fuses both legs — the best of each\n");

  await pool.end();
}

main().catch((error) => {
  console.error("Evaluation failed:", error);
  process.exit(1);
});
