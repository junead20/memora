// Local deterministic embedding model — used when no OPENAI_API_KEY is configured.
//
// This is a hashing-trick (feature hashing) model: tokens, bigrams and character
// trigrams are projected into a fixed 1536-dimensional space with signed hash
// projections, then L2-normalised. It is NOT a neural model — it captures lexical
// and morphological similarity (shared words, word variants) rather than deep
// semantics, and is fully deterministic so the same text always yields the same
// vector. It pairs with Postgres full-text search in the hybrid retrieval engine,
// which keeps offline retrieval genuinely useful (see src/lib/ai/rag.ts).
//
// Kept dependency-free on purpose so the seed/evaluation scripts can import it
// directly with Node.

export const EMBED_DIMS = 1536;
export const LOCAL_EMBED_MODEL = "local-hash-ngram-1536-v1";

// FNV-1a 32-bit seeds — one projection per seed, plus a derived sign hash.
const SEEDS = [0x811c9dc5, 0x01000193, 0x27d4eb2f];

export const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
  "have", "has", "had", "you", "your", "our", "their", "its", "not", "but",
  "can", "will", "would", "should", "could", "into", "onto", "over", "under",
  "about", "after", "before", "between", "during", "through", "when", "where",
  "which", "who", "whom", "what", "how", "why", "any", "all", "each", "per",
  "via", "also", "than", "then", "them", "they", "there", "here", "been",
  "being", "does", "did", "doing", "out", "off", "own", "same", "such", "more",
  "most", "some", "both", "must", "may", "might", "shall", "upon", "within",
  "without", "these", "those", "using", "use", "used",
]);

function fnv1a(str: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function tokenizeForEmbedding(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // strip diacritics
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

function charTrigrams(token: string): string[] {
  const padded = `#${token}#`;
  const out: string[] = [];
  for (let i = 0; i + 3 <= padded.length; i++) out.push(padded.slice(i, i + 3));
  return out;
}

/** Cosine similarity between two equal-length vectors (0 when either is zero). */
export function cosineSimilarity(vecA: number[] | Float64Array, vecB: number[] | Float64Array): number {
  if (!vecA || !vecB || vecA.length !== vecB.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function localEmbed(text: string): number[] {
  const vec = new Float64Array(EMBED_DIMS);
  const tokens = tokenizeForEmbedding(text);
  if (tokens.length === 0) return Array.from(vec);

  const addFeature = (feature: string, weight: number) => {
    for (const seed of SEEDS) {
      const idx = fnv1a(feature, seed) % EMBED_DIMS;
      const sign = (fnv1a(feature, seed ^ 0x9e3779b9) & 1) === 0 ? 1 : -1;
      vec[idx] += sign * weight;
    }
  };

  const tf = new Map<string, number>();
  for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);

  for (const [token, count] of tf) {
    const w = 1 + Math.log(count); // sublinear term frequency
    addFeature(token, w);
    for (const g of charTrigrams(token)) addFeature(`g:${g}`, 0.3);
  }

  for (let i = 0; i < tokens.length - 1; i++) {
    addFeature(`${tokens[i]}_${tokens[i + 1]}`, 0.5);
  }

  let norm = 0;
  for (let i = 0; i < EMBED_DIMS; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < EMBED_DIMS; i++) vec[i] /= norm;
  }

  return Array.from(vec);
}
