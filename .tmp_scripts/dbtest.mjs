import pg from 'pg';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const vec = Array.from({ length: 1536 }, (_, i) => Math.sin(i) * 0.1);
await pool.query(
  `INSERT INTO "Document" (id, title, "fileHash", content, "sourceType", "orgId", "userId", "createdAt", "updatedAt")
   VALUES ('test_doc_1','t','hash_t','c','DOCUMENT',(SELECT id FROM "Organization" LIMIT 1),(SELECT id FROM "User" LIMIT 1), NOW(), NOW())
   ON CONFLICT (id) DO NOTHING`
);
const r = await pool.query(
  'INSERT INTO "Chunk" (id, content, "chunkIndex", embedding, "documentId") VALUES ($1,$2,$3,$4,$5) RETURNING embedding, tsv',
  ['test_chunk_1', 'refund processing test', 0, vec, 'test_doc_1']
);
const back = r.rows[0].embedding;
console.log('array:', Array.isArray(back), 'len:', back.length, 'numbers:', typeof back[0] === 'number', 'val0:', back[0].toFixed(4), 'expect:', vec[0].toFixed(4));
console.log('tsv trigger filled:', r.rows[0].tsv !== null);
const q = await pool.query(
  `SELECT to_tsvector('pg_catalog.english','refund processing test') @@ websearch_to_tsquery('pg_catalog.english','refund') AS hit`
);
console.log('fts match:', q.rows[0].hit);
await pool.query('DELETE FROM "Chunk" WHERE id = $1', ['test_chunk_1']);
await pool.query('DELETE FROM "Document" WHERE id = $1', ['test_doc_1']);
await pool.end();
console.log('roundtrip OK');
