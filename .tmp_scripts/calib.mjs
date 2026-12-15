// Calibrate extractive-mode thresholds against the seeded corpus using production code.
import pg from "pg";
import { localEmbed, cosineSimilarity } from "../src/lib/ai/local-embeddings.ts";
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const org = (await pool.query(`SELECT id FROM "Organization" WHERE slug='memora-demo'`)).rows[0];
const rows = (await pool.query(`SELECT c.id, c.embedding, d.title FROM "Chunk" c JOIN "Document" d ON d.id=c."documentId" WHERE d."orgId"=$1`, [org.id])).rows;
const tests = [
  "How many paid vacation days do employees get?",
  "hotel per diem in New York",
  "Sev-1 response time",
  "database connection pooling limit",
  "What is the capital of France?",
  "best pizza recipe for a party",
  "who won the football match yesterday",
];
for (const q of tests) {
  const qv = localEmbed(q);
  const top = rows.map(r => ({ t: r.title.slice(0, 28), s: cosineSimilarity(qv, r.embedding) })).sort((a,b)=>b.s-a.s).slice(0,3);
  console.log(q.padEnd(46), top.map(x => `${x.s.toFixed(3)}`).join("  "), "|", top[0].t);
}
await pool.end();
