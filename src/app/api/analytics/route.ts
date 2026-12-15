// Workspace analytics + audit feed. Admin only: it exposes org-wide activity,
// including questions asked by other members and cross-department document titles.
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api";
import { getEmbeddingProvider } from "@/lib/ai/embeddings";
import { getVectorEngineStatus } from "@/lib/ai/rag";
import { CHAT_MODEL, isAiConfigured } from "@/lib/ai/config";
import prisma from "@/lib/prisma";

const TIMELINE_DAYS = 14;

export async function GET() {
  const guard = await requireAdmin();
  if ("error" in guard) return guard.error;
  const orgId = guard.user.orgId;

  const firstDay = new Date();
  firstDay.setHours(0, 0, 0, 0);
  firstDay.setDate(firstDay.getDate() - (TIMELINE_DAYS - 1));

  const [
    documentsByStatus,
    chunkCount,
    membersByRole,
    pendingInvites,
    questionStats,
    timelineRows,
    bySource,
    byDepartment,
    topQuestions,
    activities,
    serverVersion,
    vectorEngine,
  ] = await Promise.all([
    prisma.document.groupBy({ by: ["status"], where: { orgId }, _count: { id: true } }),
    prisma.chunk.count({ where: { document: { orgId } } }),
    prisma.user.groupBy({ by: ["role"], where: { orgId, passwordHash: { not: null } }, _count: { id: true } }),
    prisma.user.count({ where: { orgId, passwordHash: null, inviteTokenHash: { not: null } } }),
    prisma.$queryRaw<
      { questions: bigint; answered: bigint; avglatencyms: bigint | null; extractive: bigint; generated: bigint }[]
    >`
      SELECT count(*) AS "questions",
             count(*) FILTER (WHERE COALESCE((details->>'sourcesCount')::int, 0) > 0) AS "answered",
             AVG((details->>'latencyMs')::bigint) FILTER (WHERE details ? 'latencyMs') AS "avglatencyms",
             count(*) FILTER (WHERE details->>'mode' = 'extractive') AS "extractive",
             count(*) FILTER (WHERE details->>'mode' <> 'extractive') AS "generated"
      FROM "Activity"
      WHERE "orgId" = ${orgId} AND type = 'QUESTION_ASKED'`,
    prisma.$queryRaw<{ day: Date; uploads: bigint; questions: bigint }[]>`
      SELECT date_trunc('day', "createdAt") AS "day",
             count(*) FILTER (WHERE type = 'DOCUMENT_UPLOADED') AS "uploads",
             count(*) FILTER (WHERE type = 'QUESTION_ASKED') AS "questions"
      FROM "Activity"
      WHERE "orgId" = ${orgId} AND "createdAt" >= ${firstDay}
      GROUP BY 1
      ORDER BY 1`,
    prisma.document.groupBy({ by: ["sourceType"], where: { orgId }, _count: { id: true } }),
    prisma.document.groupBy({ by: ["department"], where: { orgId, status: "APPROVED" }, _count: { id: true } }),
    prisma.$queryRaw<{ query: string; count: bigint }[]>`
      SELECT details->>'query' AS "query", count(*) AS "count"
      FROM "Activity"
      WHERE "orgId" = ${orgId} AND type = 'QUESTION_ASKED' AND details ? 'query'
      GROUP BY 1
      ORDER BY 2 DESC, 1 ASC
      LIMIT 8`,
    prisma.activity.findMany({
      where: { orgId },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { user: { select: { name: true, email: true } } },
    }),
    prisma.$queryRaw<{ version: string }[]>`SHOW server_version`,
    getVectorEngineStatus(),
  ]);

  // Fill missing days so the chart has a continuous axis
  const byDay = new Map(timelineRows.map((r) => [new Date(r.day).toDateString(), r]));
  const timeline = Array.from({ length: TIMELINE_DAYS }, (_, i) => {
    const day = new Date(firstDay);
    day.setDate(firstDay.getDate() + i);
    const row = byDay.get(day.toDateString());
    return {
      date: day.toISOString().slice(0, 10),
      uploads: Number(row?.uploads ?? 0),
      questions: Number(row?.questions ?? 0),
    };
  });

  const qs = questionStats[0];
  const embedding = getEmbeddingProvider();

  return NextResponse.json({
    stats: {
      documents: documentsByStatus.reduce((sum, s) => sum + s._count.id, 0),
      documentsByStatus: Object.fromEntries(documentsByStatus.map((s) => [s.status, s._count.id])),
      chunks: chunkCount,
      members: membersByRole.reduce((sum, s) => sum + s._count.id, 0),
      membersByRole: Object.fromEntries(membersByRole.map((s) => [s.role, s._count.id])),
      pendingInvites,
      questions: Number(qs?.questions ?? 0),
      answeredQuestions: Number(qs?.answered ?? 0),
      avgLatencyMs: qs?.avglatencyms === null ? null : Number(qs?.avglatencyms ?? 0),
      extractiveAnswers: Number(qs?.extractive ?? 0),
      generatedAnswers: Number(qs?.generated ?? 0),
    },
    timeline,
    bySource: bySource.map((s) => ({ type: s.sourceType, count: s._count.id })),
    byDepartment: byDepartment.map((s) => ({ department: s.department, count: s._count.id })),
    topQuestions: topQuestions.map((q) => ({ query: q.query, count: Number(q.count) })),
    activities: activities.map((act) => ({
      id: act.id,
      type: act.type,
      createdAt: act.createdAt.toISOString(),
      details: (act.details ?? {}) as Record<string, unknown>,
      user: act.user,
    })),
    system: {
      database: { status: "connected", version: serverVersion[0]?.version ?? "unknown" },
      vectorEngine,
      embedding: { provider: embedding.provider, model: embedding.model },
      chat: { mode: isAiConfigured ? "gpt-4o" : "extractive", model: CHAT_MODEL },
    },
  });
}
