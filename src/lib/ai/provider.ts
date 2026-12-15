// Single OpenAI provider instance built from the validated key, so embeddings and chat
// always agree on credentials (and never pick up a raw, possibly malformed env value).
import { createOpenAI } from "@ai-sdk/openai";
import { OPENAI_API_KEY } from "./config";

export const openai = createOpenAI({
  apiKey: OPENAI_API_KEY ?? undefined,
});
