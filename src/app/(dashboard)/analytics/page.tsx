"use client";

// Admin analytics: usage timeline, knowledge distribution, top questions, audit feed
// and live system health (database / vector engine / embedding provider).
import React, { useState } from "react";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import { useApi } from "@/hooks/useApi";
import {
  BarChart2,
  FileText,
  Layers,
  Users,
  Activity,
  MessageSquare,
  Sparkles,
  TrendingUp,
  RefreshCw,
  Cpu,
  ShieldCheck,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { DEPARTMENT_LABELS, SOURCE_TYPE_LABELS } from "@/lib/utils";

interface AnalyticsData {
  stats: {
    documents: number;
    documentsByStatus: Record<string, number>;
    chunks: number;
    members: number;
    membersByRole: Record<string, number>;
    pendingInvites: number;
    questions: number;
    answeredQuestions: number;
    avgLatencyMs: number | null;
    extractiveAnswers: number;
    generatedAnswers: number;
  };
  timeline: { date: string; uploads: number; questions: number }[];
  bySource: { type: string; count: number }[];
  byDepartment: { department: string; count: number }[];
  topQuestions: { query: string; count: number }[];
  activities: {
    id: string;
    type: string;
    createdAt: string;
    details: Record<string, unknown>;
    user: { name: string | null; email: string };
  }[];
  system: {
    database: { status: string; version: string };
    vectorEngine: { pgvector: boolean; hnswIndex: boolean; mode: string };
    embedding: { provider: string; model: string };
    chat: { mode: string; model: string };
  };
}

function describeActivity(act: AnalyticsData["activities"][number]) {
  const name = act.user?.name || act.user?.email || "Someone";
  const d = act.details ?? {};
  switch (act.type) {
    case "DOCUMENT_UPLOADED":
      return <span><strong>{name}</strong> uploaded <em>{String(d.documentTitle ?? "a document")}</em> — {String(d.chunkCount ?? 0)} chunks, quality {String(d.qualityScore ?? "—")}/100</span>;
    case "DOCUMENT_APPROVED":
      return <span><strong>{name}</strong> approved <em>{String(d.documentTitle ?? "a document")}</em></span>;
    case "DOCUMENT_REJECTED":
      return <span><strong>{name}</strong> rejected <em>{String(d.documentTitle ?? "a document")}</em>{d.reason ? ` — "${String(d.reason)}"` : ""}</span>;
    case "DOCUMENT_REINDEXED":
      return <span><strong>{name}</strong> re-indexed {String(d.count ?? 0)} document(s) with {String(d.model ?? "the active model")}</span>;
    case "QUESTION_ASKED":
      return <span><strong>{name}</strong> asked: <em>“{String(d.query ?? "…").slice(0, 120)}”</em> — {String(d.sourcesCount ?? 0)} citations ({String(d.mode ?? "unknown")})</span>;
    case "MEMBER_INVITED":
      return <span><strong>{name}</strong> invited {String(d.email ?? "a member")} as {String(d.role ?? "MEMBER")}</span>;
    case "MEMBER_UPDATED":
      return <span><strong>{name}</strong> updated {String(d.memberName ?? d.memberId ?? "a member")}</span>;
    case "MEMBER_REMOVED":
      return <span><strong>{name}</strong> removed {String(d.email ?? "a member")}</span>;
    case "SETTINGS_UPDATED":
      return <span><strong>{name}</strong> updated ingestion settings</span>;
    case "KNOWLEDGE_UPDATED":
      return <span><strong>{name}</strong> deleted <em>{String(d.documentTitle ?? "a document")}</em></span>;
    default:
      return <span><strong>{name}</strong> — {act.type}</span>;
  }
}

function activityIcon(type: string) {
  if (type.startsWith("DOCUMENT")) return <FileText style={{ width: 14, height: 14 }} />;
  if (type === "QUESTION_ASKED") return <MessageSquare style={{ width: 14, height: 14 }} />;
  if (type.startsWith("MEMBER")) return <Users style={{ width: 14, height: 14 }} />;
  if (type === "SETTINGS_UPDATED") return <ShieldCheck style={{ width: 14, height: 14 }} />;
  return <Activity style={{ width: 14, height: 14 }} />;
}

function StatCard({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string | number; color: string }) {
  return (
    <Card variant="glass" className="flex items-center gap-4" style={{ padding: "var(--space-5)" }}>
      <div style={{ background: `var(--accent-${color}-subtle)`, padding: "var(--space-3)", borderRadius: "var(--radius-md)", color: `var(--accent-${color})`, display: "flex" }}>
        {icon}
      </div>
      <div>
        <div style={{ fontSize: "11px", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>{label}</div>
        <div style={{ fontSize: "var(--text-2xl)", fontWeight: 700 }}>{value}</div>
      </div>
    </Card>
  );
}

function BarRow({ label, count, total, gradient }: { label: string; count: number; total: number; gradient: string }) {
  const pct = total > 0 ? (count / total) * 100 : 0;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between items-center" style={{ fontSize: "var(--text-xs)" }}>
        <span>{label}</span>
        <span style={{ fontWeight: 600 }}>{count} ({pct.toFixed(0)}%)</span>
      </div>
      <div style={{ height: "6px", width: "100%", background: "var(--bg-tertiary)", borderRadius: "var(--radius-full)", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: gradient, borderRadius: "var(--radius-full)" }} />
      </div>
    </div>
  );
}

export default function AnalyticsPage() {
  const toast = useToast();
  const { data, loading, reload } = useApi<AnalyticsData>("/api/analytics");
  const [reindexing, setReindexing] = useState(false);

  const runReindex = async () => {
    setReindexing(true);
    try {
      const res = await fetch("/api/documents/reindex", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Re-index failed");
      toast.success(json.message);
      reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Re-index failed");
    } finally {
      setReindexing(false);
    }
  };

  if (loading || !data) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "var(--space-6)" }}>
          {[...Array(4)].map((_, i) => (
            <div key={i} className="skeleton" style={{ height: "110px", borderRadius: "var(--radius-lg)" }} />
          ))}
        </div>
        <div className="skeleton" style={{ height: "300px", borderRadius: "var(--radius-lg)" }} />
      </div>
    );
  }

  const { stats, timeline, bySource, byDepartment, topQuestions, activities, system } = data;
  const maxTimeline = Math.max(...timeline.map((t) => Math.max(t.uploads, t.questions)), 1);
  const totalBySource = bySource.reduce((sum, s) => sum + s.count, 0);
  const totalByDept = byDepartment.reduce((sum, s) => sum + s.count, 0);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="heading-3" style={{ marginBottom: "var(--space-2)" }}>Analytics</h1>
        <p className="text-secondary">Organizational memory usage, retrieval quality signals and audit trail.</p>
      </div>

      {/* Stats */}
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "var(--space-6)" }}>
        <StatCard icon={<FileText style={{ width: 24, height: 24 }} />} label="Documents" value={stats.documents} color="primary" />
        <StatCard icon={<Layers style={{ width: 24, height: 24 }} />} label="Vector chunks" value={stats.chunks} color="secondary" />
        <StatCard icon={<Users style={{ width: 24, height: 24 }} />} label="Active members" value={stats.members} color="success" />
        <StatCard
          icon={<MessageSquare style={{ width: 24, height: 24 }} />}
          label="Questions answered"
          value={stats.questions}
          color="warning"
        />
      </div>

      {/* Retrieval quality strip */}
      <Card variant="glass" style={{ padding: "var(--space-6)" }}>
        <h3 className="heading-4" style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-4)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
          <Sparkles style={{ width: 18, height: 18, color: "var(--accent-secondary)" }} />
          Retrieval health
        </h3>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "var(--space-4)", fontSize: "var(--text-sm)" }}>
          <div>
            <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>CITED ANSWERS</div>
            <div style={{ fontWeight: 700, fontSize: "var(--text-lg)" }}>
              {stats.answeredQuestions} / {stats.questions}
              {stats.questions > 0 && (
                <span style={{ fontSize: "var(--text-xs)", color: "var(--accent-success)", marginLeft: "6px" }}>
                  {Math.round((stats.answeredQuestions / stats.questions) * 100)}%
                </span>
              )}
            </div>
          </div>
          <div>
            <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>AVG END-TO-END LATENCY</div>
            <div style={{ fontWeight: 700, fontSize: "var(--text-lg)" }}>
              {stats.avgLatencyMs !== null ? `${(stats.avgLatencyMs / 1000).toFixed(1)}s` : "—"}
            </div>
          </div>
          <div>
            <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>ANSWER MODES</div>
            <div style={{ fontWeight: 700, fontSize: "var(--text-lg)" }}>
              {stats.generatedAnswers} AI · {stats.extractiveAnswers} extractive
            </div>
          </div>
          <div>
            <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>PENDING REVIEW</div>
            <div style={{ fontWeight: 700, fontSize: "var(--text-lg)", color: stats.documentsByStatus.PENDING_APPROVAL ? "var(--accent-warning)" : undefined }}>
              {stats.documentsByStatus.PENDING_APPROVAL ?? 0}
            </div>
          </div>
        </div>
      </Card>

      {/* Timeline */}
      <Card variant="glass" style={{ padding: "var(--space-6)" }}>
        <h3 className="heading-4" style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-4)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
          <BarChart2 style={{ width: 18, height: 18, color: "var(--accent-primary)" }} />
          Last 14 days
        </h3>
        <div className="flex items-end gap-1" style={{ height: "120px" }}>
          {timeline.map((day) => (
            <div key={day.date} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }} title={`${day.date}: ${day.uploads} uploads, ${day.questions} questions`}>
              <div style={{ display: "flex", alignItems: "flex-end", gap: "2px", height: "96px", width: "100%", justifyContent: "center" }}>
                <div style={{ width: "8px", height: `${(day.uploads / maxTimeline) * 96}px`, minHeight: day.uploads ? "3px" : 0, background: "var(--gradient-primary)", borderRadius: "2px 2px 0 0" }} />
                <div style={{ width: "8px", height: `${(day.questions / maxTimeline) * 96}px`, minHeight: day.questions ? "3px" : 0, background: "var(--gradient-secondary)", borderRadius: "2px 2px 0 0" }} />
              </div>
              <span style={{ fontSize: "8px", color: "var(--text-muted)" }}>{day.date.slice(5)}</span>
            </div>
          ))}
        </div>
        <div className="flex gap-4" style={{ marginTop: "var(--space-3)", fontSize: "10px", color: "var(--text-muted)" }}>
          <span className="flex items-center gap-1"><span style={{ width: 8, height: 8, borderRadius: 2, background: "var(--gradient-primary)" }} /> Uploads</span>
          <span className="flex items-center gap-1"><span style={{ width: 8, height: 8, borderRadius: 2, background: "var(--gradient-secondary)" }} /> Questions</span>
        </div>
      </Card>

      {/* Distributions + system */}
      <div className="flex" style={{ gap: "var(--space-6)", flexWrap: "wrap" }}>
        <Card variant="glass" style={{ flex: "1 1 300px", padding: "var(--space-6)" }}>
          <h3 className="heading-4" style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-4)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
            <TrendingUp style={{ width: 18, height: 18, color: "var(--accent-secondary)" }} />
            Memory distribution
          </h3>
          <div className="flex flex-col gap-4">
            {bySource.length === 0 ? (
              <p className="text-secondary" style={{ fontSize: "var(--text-sm)" }}>No documents yet.</p>
            ) : (
              bySource.map((item) => (
                <BarRow
                  key={item.type}
                  label={SOURCE_TYPE_LABELS[item.type] ?? item.type}
                  count={item.count}
                  total={totalBySource}
                  gradient="var(--gradient-primary)"
                />
              ))
            )}
            <hr className="divider" />
            {byDepartment.map((item) => (
              <BarRow
                key={item.department}
                label={DEPARTMENT_LABELS[item.department] ?? item.department}
                count={item.count}
                total={totalByDept}
                gradient="var(--gradient-secondary)"
              />
            ))}
          </div>
        </Card>

        <Card variant="glass" style={{ flex: "1 1 300px", padding: "var(--space-6)" }}>
          <h3 className="heading-4" style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-4)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
            <Cpu style={{ width: 18, height: 18, color: "var(--accent-warning)" }} />
            System health
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)", fontSize: "var(--text-sm)" }}>
            {[
              {
                label: "Database",
                ok: system.database.status === "connected",
                value: `PostgreSQL ${system.database.version.split(" ")[0]}`,
              },
              {
                label: "Vector engine",
                ok: true,
                value:
                  system.vectorEngine.mode === "pgvector-index"
                    ? "pgvector (HNSW index)"
                    : system.vectorEngine.mode === "pgvector-exact"
                      ? "pgvector (exact scan)"
                      : "in-process exact search",
                hint: system.vectorEngine.pgvector ? undefined : "Install the pgvector extension for in-database ANN search",
              },
              {
                label: "Embeddings",
                ok: true,
                value: `${system.embedding.provider === "openai" ? "OpenAI" : "Local model"} · ${system.embedding.model}`,
              },
              {
                label: "Answer generation",
                ok: system.chat.mode === "gpt-4o",
                value: system.chat.mode === "gpt-4o" ? `GPT-4o (${system.chat.model})` : "Extractive (no OPENAI_API_KEY)",
              },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3">
                <span className="text-secondary" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  {row.ok ? <CheckCircle2 style={{ width: 13, height: 13, color: "var(--accent-success)" }} /> : <XCircle style={{ width: 13, height: 13, color: "var(--accent-warning)" }} />}
                  {row.label}
                </span>
                <span style={{ fontWeight: 600, textAlign: "right" }} title={row.hint}>{row.value}</span>
              </div>
            ))}
            <Button variant="secondary" className="btn-sm" isLoading={reindexing} onClick={runReindex} style={{ justifyContent: "center" }}>
              <RefreshCw style={{ width: 14, height: 14, marginRight: 6 }} />
              Re-index with active model
            </Button>
          </div>
        </Card>
      </div>

      {/* Top questions + activity feed */}
      <div className="flex" style={{ gap: "var(--space-6)", flexWrap: "wrap" }}>
        <Card variant="glass" style={{ flex: "1 1 300px", padding: "var(--space-6)" }}>
          <h3 className="heading-4" style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-4)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
            <MessageSquare style={{ width: 18, height: 18, color: "var(--accent-primary)" }} />
            Most asked
          </h3>
          {topQuestions.length === 0 ? (
            <p className="text-secondary" style={{ fontSize: "var(--text-sm)" }}>No questions recorded yet.</p>
          ) : (
            <div className="flex flex-col gap-3" style={{ fontSize: "var(--text-xs)" }}>
              {topQuestions.map((q, i) => (
                <div key={`${q.query}-${i}`} className="flex justify-between gap-3" style={{ padding: "var(--space-2) var(--space-3)", background: "var(--surface-subtle)", borderRadius: "var(--radius-md)" }}>
                  <span style={{ flex: 1 }}>“{q.query.slice(0, 90)}”</span>
                  <Badge variant="secondary">×{q.count}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card variant="glass" style={{ flex: "2 1 460px", padding: "var(--space-6)" }}>
          <h3 className="heading-4" style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-4)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
            <Activity style={{ width: 18, height: 18, color: "var(--accent-primary)" }} />
            Audit trail
          </h3>
          {activities.length === 0 ? (
            <p className="text-secondary" style={{ fontSize: "var(--text-sm)" }}>No activity yet.</p>
          ) : (
            <div className="flex flex-col gap-3" style={{ maxHeight: "380px", overflowY: "auto", paddingRight: "var(--space-2)" }}>
              {activities.map((act) => (
                <div
                  key={act.id}
                  style={{
                    padding: "var(--space-3) var(--space-4)",
                    borderRadius: "var(--radius-md)",
                    background: "var(--surface-subtle)",
                    border: "1px solid var(--border-subtle)",
                    display: "flex",
                    gap: "var(--space-3)",
                    alignItems: "flex-start",
                    fontSize: "var(--text-xs)",
                  }}
                >
                  <div
                    style={{
                      background: "var(--accent-primary-subtle)",
                      padding: "var(--space-1)",
                      borderRadius: "var(--radius-sm)",
                      color: "var(--accent-primary)",
                      display: "flex",
                      flexShrink: 0,
                    }}
                  >
                    {activityIcon(act.type)}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ color: "var(--text-primary)", lineHeight: 1.5 }}>{describeActivity(act)}</div>
                    <div style={{ fontSize: "9px", color: "var(--text-muted)", marginTop: "4px" }}>
                      {new Date(act.createdAt).toLocaleString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
