// Embedding provider abstraction.
//
// Provider selection is deliberate and explicit:
//  - a valid OPENAI key → OpenAI embeddings (text-embedding-3-small by default)
//  - otherwise          → the local deterministic hashing model (local-embeddings.ts)
//
// Every document records the model id that produced its chunk vectors
// (Document.embeddingModel). Retrieval only compares vectors inside one model's
// space, so a provider switch never produces nonsense results — stale documents
// drop out of the vector leg (keyword search still covers them) until re-indexed.
//
// Runtime failure policy: query embedding falls back to the local model for that
// request (see retrieval), so an OpenAI outage degrades search instead of breaking it.
import { embed, embedMany } from "ai";
import { openai } from "./provider";
import { EMBED_DIMS, EMBED_INPUT_MAX_CHARS, OPENAI_EMBEDDING_MODEL, isAiConfigured } from "./config";
import { LOCAL_EMBED_MODEL, localEmbed } from "./local-embeddings";

export interface EmbeddingProvider {
  provider: "openai" | "local";
  model: string;
  dims: number;
}

export function getEmbeddingProvider(): EmbeddingProvider {
  if (isAiConfigured) {
    return { provider: "openai", model: OPENAI_EMBEDDING_MODEL, dims: EMBED_DIMS };
  }
  return { provider: "local", model: LOCAL_EMBED_MODEL, dims: EMBED_DIMS };
}

/** The local model is always available and is the universal fallback. */
export function getLocalProvider(): EmbeddingProvider {
  return { provider: "local", model: LOCAL_EMBED_MODEL, dims: EMBED_DIMS };
}

function assertDims(vector: number[], model: string) {
  if (!Array.isArray(vector) || vector.length !== EMBED_DIMS) {
    throw new Error(
      `Embedding model "${model}" returned ${vector?.length ?? 0} dimensions, expected ${EMBED_DIMS}. ` +
        "Use a 1536-dimension model (text-embedding-3-small) or request dimensions=1536.",
    );
  }
  return vector;
}

/** Embed a single text (a query) with the active provider. Throws on provider failure. */
export async function embedText(text: string): Promise<number[]> {
  const active = getEmbeddingProvider();
  if (active.provider === "local") return localEmbed(text);

  try {
    const { embedding } = await embed({
      model: openai.embedding(active.model),
      value: text.slice(0, EMBED_INPUT_MAX_CHARS),
      // text-embedding-3 models support Matryoshka truncation: force 1536 dims
      providerOptions: { openai: { dimensions: EMBED_DIMS } },
    });
    return assertDims(embedding, active.model);
  } catch (error: unknown) {
    if (error instanceof Error && error.message.startsWith("Embedding model")) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Embedding provider (${active.model}) failed: ${message}`);
  }
}

/** Embed a batch of chunk texts. OpenAI requests are grouped to stay within API limits. */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  const active = getEmbeddingProvider();
  if (active.provider === "local") return texts.map((t) => localEmbed(t));

  const BATCH = 96;
  const out: number[][] = [];
  try {
    for (let i = 0; i < texts.length; i += BATCH) {
      const slice = texts.slice(i, i + BATCH).map((t) => t.slice(0, EMBED_INPUT_MAX_CHARS));
      const { embeddings } = await embedMany({
        model: openai.embedding(active.model),
        values: slice,
        maxRetries: 2,
        providerOptions: { openai: { dimensions: EMBED_DIMS } },
      });
      for (const embedding of embeddings) out.push(assertDims(embedding, active.model));
    }
    return out;
  } catch (error: unknown) {
    if (error instanceof Error && error.message.startsWith("Embedding model")) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Embedding provider (${active.model}) failed: ${message}`);
  }
}
