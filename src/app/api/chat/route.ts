// Chat endpoint — RAG over organizational memory, streamed as AI SDK UI messages.
//
// Citations travel as message metadata (start + finish chunks) so the client can
// render sources while the answer streams. Two answer modes, chosen automatically:
//  - GPT-4o synthesis when OPENAI_API_KEY is configured (the paper's primary mode)
//  - extractive mode otherwise: sentences quoted from the retrieved chunks with
//    citation markers — never invents text, and says so when it can't answer.
import { after } from "next/server";
import { z } from "zod";
import { createUIMessageStream, createUIMessageStreamResponse, streamText } from "ai";
import { requireOrgUser, jsonError } from "@/lib/api";
import { retrieveContext, formatContext, composeExtractiveAnswer, isGroundedAnswer } from "@/lib/ai/rag";
import { openai } from "@/lib/ai/provider";
import { CHAT_MODEL, SYSTEM_PROMPT, isAiConfigured } from "@/lib/ai/config";
import { rateLimit } from "@/lib/rate-limit";
import prisma from "@/lib/prisma";
import type { MemoraMessageMetadata, MemoraUIMessage, ChatSource } from "@/lib/types";
import type { Prisma } from "@/generated/prisma/client";

const bodySchema = z.object({
  conversationId: z.string().min(1).nullable().optional(),
  messages: z
    .array(
      z.object({
        id: z.string().optional(),
        role: z.enum(["user", "assistant", "system"]),
        parts: z.array(z.unknown()),
      }).passthrough(), // Allow additional fields from AI SDK
    )
    .min(1)
    .max(60),
}).passthrough(); // Allow additional top-level fields

/** Concatenated text of a UI message's text parts. */
function textOf(parts: unknown[]): string {
  return parts
    .filter((part): part is { type: "text"; text: string } => {
      const p = part as { type?: string; text?: unknown } | null;
      return p?.type === "text" && typeof p.text === "string";
    })
    .map((part) => part.text)
    .join("\n")
    .trim();
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const user = guard.user;

  const limit = rateLimit(`chat:${user.id}`, 30, 60_000);
  if (!limit.ok) return jsonError("Too many messages. Please wait a minute.", 429);

  const raw = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    console.error("Chat validation error:", JSON.stringify(parsed.error.issues, null, 2));
    console.error("Received body:", JSON.stringify(raw, null, 2));
    return jsonError("Invalid chat request", 400);
  }
  const body = parsed.data;

  const lastUser = [...body.messages].reverse().find((m) => m.role === "user");
  const query = lastUser ? textOf(lastUser.parts) : "";
  if (!query) return jsonError("A non-empty user message is required", 400);
  if (query.length > 4000) return jsonError("Message is too long (4000 characters max)", 400);

  // Conversation ownership — prevents posting into another user's conversation.
  let conversationId: string;
  if (body.conversationId && typeof body.conversationId === 'string') {
    const owned = await prisma.conversation.findFirst({
      where: { id: body.conversationId, userId: user.id },
      select: { id: true },
    });
    if (!owned) return jsonError("Conversation not found", 404);
    conversationId = owned.id;
  } else {
    const created = await prisma.conversation.create({
      data: { userId: user.id, title: query.replace(/\s+/g, " ").slice(0, 60) || "New conversation" },
      select: { id: true },
    });
    conversationId = created.id;
  }

  // Grounded context, scoped to what this user may read.
  const retrievalStart = Date.now();
  const citations = await retrieveContext(query, user, 10);
  const retrievalMs = Date.now() - retrievalStart;

  const sources: ChatSource[] = citations.map(({ content: _content, ...rest }) => rest);
  // Never ask the model to answer from its own knowledge when retrieval found no evidence.
  const mode: MemoraMessageMetadata["answerMode"] = isAiConfigured && citations.length > 0 ? "gpt-4o" : "extractive";
  const metadata: MemoraMessageMetadata = { conversationId, sources, answerMode: mode, retrievalMs };

  await prisma.$transaction([
    prisma.message.create({
      data: {
        role: "USER",
        content: query,
        parts: [{ type: "text", text: query }] as Prisma.InputJsonValue,
        conversationId,
      },
    }),
    prisma.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } }),
  ]);

  const persistAnswer = async (text: string, finalMode: MemoraMessageMetadata["answerMode"]) => {
    const latencyMs = Date.now() - startedAt;
    try {
      await prisma.message.create({
        data: {
          role: "ASSISTANT",
          content: text || "(no content generated)",
          parts: [{ type: "text", text: text || "(no content generated)" }] as Prisma.InputJsonValue,
          sources: sources as unknown as Prisma.InputJsonValue,
          metadata: { mode: finalMode, model: finalMode === "gpt-4o" ? CHAT_MODEL : null, retrievalMs, latencyMs } as Prisma.InputJsonValue,
          conversationId,
        },
      });
      await prisma.activity.create({
        data: {
          type: "QUESTION_ASKED",
          userId: user.id,
          orgId: user.orgId,
          details: {
            query: query.slice(0, 300),
            mode: finalMode,
            sourcesCount: citations.length,
            retrievalMs,
            latencyMs,
            conversationId,
          },
        },
      });
    } catch (error) {
      console.error("Failed to persist chat answer:", error);
    }
  };

  const writeExtractive = async (
    writer: Parameters<Parameters<typeof createUIMessageStream<MemoraUIMessage>>[0]["execute"]>[0]["writer"],
  ) => {
    const answer = composeExtractiveAnswer(query, citations);
    // Split on word boundaries while preserving exact newlines and spacing.
    const pieces = answer.split(/(\s+)/).filter(Boolean);
    writer.write({ type: "text-start", id: "answer" });
    for (let i = 0; i < pieces.length; i += 4) {
      const chunk = pieces.slice(i, i + 4).join("");
      writer.write({ type: "text-delta", id: "answer", delta: chunk });
      await new Promise((resolve) => setTimeout(resolve, 18));
    }
    writer.write({ type: "text-end", id: "answer" });
    return answer;
  };

  // ── Offline: extractive answer streamed as UI message chunks ────────────────
  if (mode === "extractive") {
    let delivered = "";
    const stream = createUIMessageStream<MemoraUIMessage>({
      execute: async ({ writer }) => {
        writer.write({ type: "start", messageMetadata: metadata });
        delivered = await writeExtractive(writer);
        writer.write({
          type: "finish",
          messageMetadata: { ...metadata, latencyMs: Date.now() - startedAt },
        });
      },
      onError: (error) => (error instanceof Error ? error.message : "Chat failed"),
    });

    after(() => persistAnswer(delivered, "extractive"));
    return createUIMessageStreamResponse({ stream });
  }

  // ── Online: synthesize over retrieved context, then verify before delivery ──
  // Prior assistant messages may contain unsupported claims; only the current
  // question and retrieved document excerpts are input to answer generation.
  const modelMessages = [{ role: "user" as const, content: query }];

  let generated = "";
  let finalMode: MemoraMessageMetadata["answerMode"] = "gpt-4o";

  const stream = createUIMessageStream<MemoraUIMessage>({
    execute: async ({ writer }) => {
      writer.write({ type: "start", messageMetadata: metadata });

      let providerFailed = false;
      try {
        const result = streamText({
          model: openai(CHAT_MODEL),
          system: `${SYSTEM_PROMPT}\n\nORGANIZATION MEMORY CONTEXT:\n${formatContext(citations)}`,
          messages: modelMessages,
          temperature: 0,
          maxRetries: 1,
        });

        for await (const part of result.fullStream) {
          if (part.type === "text-delta") {
            generated += part.text;
          } else if (part.type === "error") {
            console.error("Chat stream provider error:", part.error);
            providerFailed = true;
            break;
          }
        }
      } catch (error) {
        console.error("Chat stream error:", error);
        providerFailed = true;
      }

      if (!providerFailed && isGroundedAnswer(generated, citations)) {
        const pieces = generated.split(/(\s+)/).filter(Boolean);
        writer.write({ type: "text-start", id: "answer" });
        for (let i = 0; i < pieces.length; i += 4) {
          writer.write({ type: "text-delta", id: "answer", delta: pieces.slice(i, i + 4).join("") });
        }
        writer.write({ type: "text-end", id: "answer" });
      } else {
        // Provider failures and unsupported generations fall back to document text.
        finalMode = "extractive";
        generated = await writeExtractive(writer);
      }

      writer.write({
        type: "finish",
        messageMetadata: {
          ...metadata,
          answerMode: finalMode,
          latencyMs: Date.now() - startedAt,
        },
      });
    },
    onError: (error) => {
      console.error("Chat UI stream error:", error);
      return "The assistant could not answer right now. Please try again in a moment.";
    },
  });

  after(() => persistAnswer(generated, finalMode));
  return createUIMessageStreamResponse({ stream });
}
