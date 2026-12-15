#!/usr/bin/env node
// Seeds a demo workspace with the bundled sample_dataset documents.
//
//   npm run seed
//
// Creates (or reuses) the organization "Memora Demo" with two accounts:
//   admin@memora.local / memora123   (ADMIN — see every feature)
//   newbie@memora.local / memora123  (MEMBER — Engineering, asks the questions)
//
// Uses the exact same chunking + local-embedding code as the running app, so the
// demo corpus is retrievable by chat immediately (local mode, no API key needed).

import fs from "fs";
import path from "path";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import pg from "pg";
import { chunkDocument, normalizeText } from "../src/lib/ai/chunking.ts";
import { localEmbed } from "../src/lib/ai/local-embeddings.ts";

const PASSWORD = "memora123";
const ORG = { name: "Memora Demo", slug: "memora-demo" };
const MODEL = "local-hash-ngram-1536-v1";
const DATASET_DIR = path.join(process.cwd(), "sample_dataset");

const DEPARTMENT_BY_PREFIX = {
  eng: "ENGINEERING",
  fin: "FINANCE",
  hr: "HR",
  legal: "LEGAL",
  ops: "OPERATIONS",
};

function env(name, fallback) {
  if (process.env[name]) return process.env[name];
  // minimal .env fallback so `npm run seed` works without --env-file
  try {
    const content = fs.readFileSync(".env", "utf8");
    const match = content.match(new RegExp(`^${name}="?([^"\\n]+)"?`, "m"));
    if (match) return match[1];
  } catch {}
  return fallback;
}

async function main() {
  const pool = new pg.Pool({ connectionString: env("DATABASE_URL") });

  // ── Organization ──────────────────────────────────────────────────────────
  let org = (await pool.query(`SELECT id FROM "Organization" WHERE slug = $1`, [ORG.slug])).rows[0];
  if (!org) {
    org = (
      await pool.query(
        `INSERT INTO "Organization" (id, name, slug, "createdAt") VALUES ($1, $2, $3, NOW()) RETURNING id`,
        [crypto.randomUUID().replace(/-/g, "").slice(0, 25), ORG.name, ORG.slug],
      )
    ).rows[0];
    console.log(`✔ created organization "${ORG.name}"`);
  } else {
    console.log(`• organization "${ORG.name}" already exists`);
  }

  // ── Users ─────────────────────────────────────────────────────────────────
  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  for (const [email, name, role, department] of [
    ["admin@memora.local", "Ada Admin", "ADMIN", "GENERAL"],
    ["newbie@memora.local", "Nina Newbie", "MEMBER", "ENGINEERING"],
  ]) {
    const existing = (
      await pool.query(`SELECT id FROM "User" WHERE email = $1`, [email])
    ).rows[0];
    if (!existing) {
      await pool.query(
        `INSERT INTO "User" (id, name, email, "passwordHash", role, department, "orgId", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())`,
        [crypto.randomUUID().replace(/-/g, "").slice(0, 25), name, email, passwordHash, role, department, org.id],
      );
      console.log(`✔ created ${role.toLowerCase()} ${email} (password: ${PASSWORD})`);
    } else {
      console.log(`• user ${email} already exists`);
    }
  }

  const admin = (await pool.query(`SELECT id FROM "User" WHERE email = 'admin@memora.local'`)).rows[0];

  // ── Documents ─────────────────────────────────────────────────────────────
  const files = (await fs.promises.readdir(DATASET_DIR)).filter((f) => f.endsWith(".md")).sort();
  let ingested = 0;
  let skipped = 0;

  for (const file of files) {
    const buffer = await fs.promises.readFile(path.join(DATASET_DIR, file));
    const hash = crypto.createHash("sha256").update(buffer).digest("hex");

    const existing = (
      await pool.query(`SELECT id FROM "Document" WHERE "orgId" = $1 AND "fileHash" = $2`, [org.id, hash])
    ).rows[0];
    if (existing) {
      skipped += 1;
      continue;
    }

    const raw = buffer.toString("utf8");
    const text = normalizeText(raw);
    const title = raw.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? file.replace(/\.md$/, "").replace(/_/g, " ");
    const prefix = file.split("_")[0];
    const department = DEPARTMENT_BY_PREFIX[prefix] ?? "GENERAL";
    const tags = file.replace(/\.md$/, "").split("_").slice(1).filter((w) => w.length > 2);

    const chunks = chunkDocument({ text }, 1000, 150);
    const docId = crypto.randomUUID().replace(/-/g, "").slice(0, 25);

    await pool.query("BEGIN");
    try {
      await pool.query(
        `INSERT INTO "Document" (id, title, "fileHash", "fileName", "mimeType", "fileSize", content,
            "sourceType", department, status, "autoValidationMeta", "embeddingModel", "wordCount",
            "userId", "orgId", "reviewedById", tags, "createdAt", "updatedAt")
         VALUES ($1,$2,$3,$4,'text/markdown',$5,$6,'DOCUMENT',$7,'APPROVED',$8,$9,$10,$11,$12,$11,$13,NOW(),NOW())`,
        [
          docId,
          title,
          hash,
          file,
          buffer.length,
          text,
          department,
          JSON.stringify({ qualityScore: 90, warnings: [], sensitiveDataDetected: false, autoApproved: true, wordCount: text.split(/\s+/).length, readability: "HIGH" }),
          MODEL,
          text.split(/\s+/).filter(Boolean).length,
          admin.id,
          org.id,
          tags,
        ],
      );

      for (let i = 0; i < chunks.length; i++) {
        await pool.query(
          `INSERT INTO "Chunk" (id, content, "chunkIndex", embedding, "documentId", metadata, "createdAt")
           VALUES ($1,$2,$3,$4,$5,$6,NOW())`,
          [
            crypto.randomUUID().replace(/-/g, "").slice(0, 25),
            chunks[i].content,
            chunks[i].chunkIndex,
            localEmbed(chunks[i].content),
            docId,
            JSON.stringify({ source: file, heading: chunks[i].metadata.heading, length: chunks[i].content.length }),
          ],
        );
      }

      await pool.query(
        `INSERT INTO "Activity" (id, type, details, "userId", "orgId", "createdAt")
         VALUES ($1,'DOCUMENT_UPLOADED',$2,$3,$4,NOW())`,
        [
          crypto.randomUUID().replace(/-/g, "").slice(0, 25),
          JSON.stringify({ documentId: docId, documentTitle: title, chunkCount: chunks.length, status: "APPROVED", seed: true }),
          admin.id,
          org.id,
        ],
      );

      await pool.query("COMMIT");
      ingested += 1;
      console.log(`✔ ingested "${title}" (${chunks.length} chunks, ${department})`);
    } catch (error) {
      await pool.query("ROLLBACK");
      throw error;
    }
  }

  console.log(`\nDone: ${ingested} ingested, ${skipped} already present.`);
  console.log(`\nSign in at http://localhost:3000/login:`);
  console.log(`  admin@memora.local  / ${PASSWORD}   (admin — review queue, analytics, settings)`);
  console.log(`  newbie@memora.local / ${PASSWORD}   (member — realistic new-hire view)`);
  await pool.end();
}

main().catch((error) => {
  console.error("Seed failed:", error);
  process.exit(1);
});
