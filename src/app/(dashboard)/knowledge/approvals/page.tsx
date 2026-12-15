"use client";

// Admin approval queue: documents that need a human decision before entering memory.
import React, { useState } from "react";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import Badge from "@/components/ui/Badge";
import EmptyState from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/Confirm";
import { useApi } from "@/hooks/useApi";
import { CheckCircle, XCircle, FileText, AlertTriangle, Loader2 } from "lucide-react";
import { relativeTime, DEPARTMENT_LABELS, SOURCE_TYPE_LABELS } from "@/lib/utils";

interface PendingDocument {
  id: string;
  title: string;
  sourceType: string;
  department: string;
  fileName: string | null;
  wordCount: number | null;
  createdAt: string;
  chunkCount: number;
  preview: string;
  autoValidationMeta: {
    qualityScore?: number;
    warnings?: string[];
    sensitiveDataDetected?: boolean;
  } | null;
  uploadedBy: { name: string | null; email: string } | null;
}

export default function ApprovalsPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, reload } = useApi<{ documents: PendingDocument[] }>("/api/documents/approvals");
  const documents = data?.documents ?? [];
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [processing, setProcessing] = useState<string | null>(null);

  const act = async (doc: PendingDocument, action: "APPROVE" | "REJECT") => {
    if (action === "REJECT") {
      const reason = (rejectionReasons[doc.id] ?? "").trim();
      if (reason.length < 3) {
        toast.error("Write a short rejection reason so the uploader knows what to fix.");
        return;
      }
      const ok = await confirm({
        title: "Reject this document?",
        message: `"${doc.title}" will be marked rejected and won't be searchable. The uploader will see your reason.`,
        confirmLabel: "Reject",
        danger: true,
      });
      if (!ok) return;
    }

    setProcessing(doc.id);
    try {
      const res = await fetch("/api/documents/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId: doc.id,
          action,
          reason: action === "REJECT" ? rejectionReasons[doc.id]?.trim() : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `Failed to ${action.toLowerCase()} document`);
      toast.success(action === "APPROVE" ? `"${doc.title}" is now searchable` : "Document rejected");
      reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Action failed");
    } finally {
      setProcessing(null);
    }
  };

  return (
    <div className="flex flex-col gap-6 w-full" style={{ maxWidth: "960px", margin: "0 auto" }}>
      <div>
        <h1 className="heading-2" style={{ marginBottom: "var(--space-2)" }}>Review queue</h1>
        <p className="text-secondary">
          Documents uploaded by members that need a decision before their content becomes searchable in chat.
        </p>
      </div>

      {loading ? (
        <Card variant="glass" style={{ padding: "var(--space-8)", textAlign: "center" }}>
          <Loader2 className="animate-spin" style={{ width: 24, height: 24, margin: "0 auto", color: "var(--accent-primary)" }} />
        </Card>
      ) : documents.length === 0 ? (
        <EmptyState
          icon={<CheckCircle style={{ width: 48, height: 48, color: "var(--accent-success)" }} />}
          title="All caught up!"
          message="No documents are waiting for review. New uploads appear here automatically when they don't pass automatic validation."
        />
      ) : (
        <div className="flex flex-col gap-4">
          {documents.map((doc) => {
            const validation = doc.autoValidationMeta;
            return (
              <Card key={doc.id} variant="glass" style={{ padding: "var(--space-6)" }}>
                <div className="flex justify-between items-start flex-wrap gap-4">
                  <div className="flex items-start gap-4" style={{ flex: 1, minWidth: "280px" }}>
                    <div
                      style={{
                        background: validation?.sensitiveDataDetected
                          ? "var(--accent-danger-subtle)"
                          : "var(--accent-primary-subtle)",
                        padding: "var(--space-3)",
                        borderRadius: "var(--radius-md)",
                        color: validation?.sensitiveDataDetected ? "var(--accent-danger)" : "var(--accent-primary)",
                        display: "flex",
                        flexShrink: 0,
                      }}
                    >
                      <FileText style={{ width: 24, height: 24 }} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <h3 className="heading-4" style={{ marginBottom: "var(--space-1)", fontSize: "var(--text-base)" }}>
                        {doc.title}
                      </h3>
                      <div className="flex flex-wrap gap-2" style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                        <span>By {doc.uploadedBy?.name || doc.uploadedBy?.email || "Former member"}</span>
                        <span>· {DEPARTMENT_LABELS[doc.department] ?? doc.department}</span>
                        <span>· {SOURCE_TYPE_LABELS[doc.sourceType] ?? doc.sourceType}</span>
                        <span>· {doc.chunkCount} chunks</span>
                        {doc.wordCount ? <span>· {doc.wordCount.toLocaleString()} words</span> : null}
                        <span>· {relativeTime(doc.createdAt)}</span>
                      </div>

                      {validation && (
                        <div className="flex gap-2 flex-wrap" style={{ marginTop: "var(--space-3)" }}>
                          <Badge
                            variant={
                              (validation.qualityScore ?? 0) >= 75
                                ? "success"
                                : (validation.qualityScore ?? 0) >= 50
                                  ? "warning"
                                  : "danger"
                            }
                          >
                            Quality {validation.qualityScore ?? "—"}/100
                          </Badge>
                          {validation.sensitiveDataDetected && <Badge variant="danger">Sensitive data flagged</Badge>}
                        </div>
                      )}

                      {validation?.warnings?.length ? (
                        <div style={{ marginTop: "var(--space-2)", fontSize: "var(--text-xs)", color: "var(--accent-warning)", display: "flex", flexDirection: "column", gap: "2px" }}>
                          {validation.warnings.map((w) => (
                            <span key={w} className="flex items-center gap-1">
                              <AlertTriangle style={{ width: 11, height: 11, flexShrink: 0 }} /> {w}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-col gap-3" style={{ minWidth: "280px" }}>
                    <Button
                      className="btn-primary"
                      style={{ justifyContent: "center" }}
                      disabled={processing === doc.id}
                      onClick={() => act(doc, "APPROVE")}
                    >
                      {processing === doc.id ? (
                        <Loader2 className="animate-spin" style={{ width: 16, height: 16 }} />
                      ) : (
                        <CheckCircle style={{ width: 16, height: 16, marginRight: "var(--space-2)" }} />
                      )}
                      Approve
                    </Button>
                    <div className="flex flex-col gap-2">
                      <Input
                        placeholder="Reason for rejection (required)…"
                        value={rejectionReasons[doc.id] ?? ""}
                        onChange={(e) => setRejectionReasons((prev) => ({ ...prev, [doc.id]: e.target.value }))}
                        style={{ fontSize: "var(--text-xs)" }}
                      />
                      <Button
                        variant="secondary"
                        style={{ justifyContent: "center", color: "var(--accent-danger)", borderColor: "hsla(0, 85%, 62%, 0.4)" }}
                        disabled={processing === doc.id}
                        onClick={() => act(doc, "REJECT")}
                      >
                        <XCircle style={{ width: 16, height: 16, marginRight: "var(--space-2)" }} />
                        Reject
                      </Button>
                    </div>
                  </div>
                </div>

                {doc.preview && (
                  <div
                    style={{
                      marginTop: "var(--space-4)",
                      padding: "var(--space-3) var(--space-4)",
                      background: "var(--surface-sunken)",
                      border: "1px solid var(--border-subtle)",
                      borderRadius: "var(--radius-md)",
                      fontSize: "var(--text-xs)",
                      color: "var(--text-secondary)",
                      maxHeight: "100px",
                      overflow: "hidden",
                    }}
                  >
                    <strong>Preview:</strong> {doc.preview.slice(0, 400)}
                    {doc.preview.length > 400 ? "…" : ""}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
