// verify Node 24 can import the app's pure TS modules directly
import { chunkDocument } from "../src/lib/ai/chunking.ts";
import { localEmbed } from "../src/lib/ai/local-embeddings.ts";
const chunks = chunkDocument({ text: "## A\nHello world. This is a test sentence for chunking. " + "word ".repeat(200) }, 400, 50);
console.log("chunks:", chunks.length, "first:", JSON.stringify(chunks[0]?.content.slice(0, 40)));
const v = localEmbed("refund processing workflow");
console.log("embed dims:", v.length, "norm≈1:", Math.sqrt(v.reduce((s, x) => s + x * x, 0)).toFixed(3));
