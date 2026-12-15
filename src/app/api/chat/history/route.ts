// Conversation history: list conversations, load a conversation's messages
// (as UI messages with citation metadata), or delete a conversation.
import { NextResponse } from "next/server";
import { requireOrgUser, jsonError } from "@/lib/api";
import prisma from "@/lib/prisma";

export async function GET(req: Request) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const userId = guard.user.id;

  const { searchParams } = new URL(req.url);
  const conversationId = searchParams.get("conversationId");

  // Load a specific conversation's messages as UI messages
  if (conversationId) {
    const conversation = await prisma.conversation.findFirst({
      where: { id: conversationId, userId },
    });
    if (!conversation) return jsonError("Conversation not found", 404);

    const messages = await prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: "asc" },
    });

    const uiMessages = messages.map((m) => {
      const metadata = (m.metadata ?? {}) as Record<string, unknown>;
      return {
        id: m.id,
        role: m.role === "ASSISTANT" ? ("assistant" as const) : ("user" as const),
        parts:
          Array.isArray(m.parts) && m.parts.length > 0
            ? m.parts
            : [{ type: "text" as const, text: m.content }],
        metadata: {
          conversationId,
          sources: m.sources ?? undefined,
          answerMode: (metadata.mode as string | undefined) ?? undefined,
          createdAt: m.createdAt.toISOString(),
        },
      };
    });

    return NextResponse.json({ messages: uiMessages, title: conversation.title });
  }

  // Sidebar list
  const conversations = await prisma.conversation.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    take: 100,
    select: { id: true, title: true, createdAt: true, updatedAt: true },
  });

  return NextResponse.json({ conversations });
}

export async function DELETE(req: Request) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const userId = guard.user.id;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return jsonError("Conversation ID required", 400);

  const conversation = await prisma.conversation.findFirst({
    where: { id, userId },
    select: { id: true },
  });
  if (!conversation) return jsonError("Conversation not found", 404);

  await prisma.conversation.delete({ where: { id } }); // messages cascade
  return NextResponse.json({ message: "Conversation deleted" });
}
