"use client";

// Knowledge library: department-scoped document grid with viewer, delete, and
// one-click sample dataset loading for empty workspaces.
import React, { useState } from "react";
import Card from "@/components/ui/Card";
import Input from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import Modal from "@/components/ui/Modal";
import EmptyState from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/Confirm";
import { useApi } from "@/hooks/useApi";
import { useSession } from "next-auth/react";
import { Search, Trash2, Calendar, FileText, RefreshCw, PackagePlus, AlertTriangle, Copy, Check } from "lucide-react";
import { formatBytes, relativeTime, DEPARTMENT_LABELS, SOURCE_TYPE_LABELS } from "@/lib/utils";
import type { DocumentListItem } from "@/lib/types";

interface DocumentDetail {
  id: string;
  title: string;
  content: string;
  fileName: string | null;
  fileSize: number | null;
  pageCount: number | null;
  wordCount: number | null;
  sourceType: string;
  sourceUrl: string | null;
  tags: string[];
  department: string;
  status: string;
  rejectionReason: string | null;
  autoValidationMeta: { qualityScore?: number; warnings?: string[]; sensitiveDataDetected?: boolean } | null;
  embeddingModel: string | null;
  createdAt: string;
  uploadedBy: { name: string | null; email: string } | null;
  canDelete: boolean;
  chunkCount: number;
}

interface ListResponse {
  documents: DocumentListItem[];
  pagination: { page: number; totalPages: number; total: number };
  activeModel: string;
}

const SOURCE_BADGE: Record<string, "primary" | "secondary" | "success" | "warning"> = {
  DOCUMENT: "primary",
  EMAIL: "secondary",
  CHAT: "success",
  MEETING_NOTES: "success",
  MANUAL_ENTRY: "warning",
};

export default function KnowledgeBasePage() {
  const toast = useToast();
  const confirm = useConfirm();
  const { data: session } = useSession();
  const role = (session?.user as { role?: string } | undefined)?.role;
  const isAdmin = role === "ADMIN";

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);

  const listUrl = `/api/documents?page=${page}&limit=9&search=${encodeURIComponent(search)}&type=${encodeURIComponent(typeFilter)}&status=${encodeURIComponent(statusFilter)}`;
  const { data, loading, reload } = useApi<ListResponse>(listUrl);

  const [selectedDoc, setSelectedDoc] = useState<DocumentDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [copiedContent, setCopiedContent] = useState(false);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput);
  };

  const handleOpenDoc = async (doc: DocumentListItem) => {
    setSelectedDoc({ ...doc, content: "", status: doc.status, rejectionReason: null, autoValidationMeta: null, canDelete: true, fileName: null, fileSize: null, pageCount: null, sourceUrl: null });
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/documents/detail?id=${doc.id}`);
      const json = await res.json();
      if (res.ok) setSelectedDoc(json);
      else toast.error(json.error ?? "Could not open the document.");
    } catch {
      toast.error("Could not open the document.");
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleDelete = async (doc: DocumentListItem, e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await confirm({
      title: "Delete document?",
      message: `"${doc.title}" and its ${doc.chunkCount} indexed chunks will be permanently removed from organizational memory.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;

    try {
      const res = await fetch(`/api/documents?id=${doc.id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to delete document");
      toast.success("Document deleted");
      reload();
      setSelectedDoc(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to delete document");
    }
  };

  const loadSampleDataset = async () => {
    setLoadingSample(true);
    try {
      const res = await fetch("/api/documents/sample", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to load the sample dataset");
      toast.success(json.message ?? "Sample dataset loaded");
      reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load the sample dataset");
    } finally {
      setLoadingSample(false);
    }
  };

  const documents = data?.documents ?? [];
  const pagination = data?.pagination;

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: "var(--space-8)", display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "var(--space-4)" }}>
        <div>
          <h1 className="heading-3" style={{ marginBottom: "var(--space-2)" }}>
            Knowledge Library
          </h1>
          <p className="text-secondary">
            {isAdmin
              ? "Every document in the organization, across all departments."
              : "Approved documents from your department and General — plus your own uploads."}
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {role !== "VIEWER" && (
            <Button variant="secondary" onClick={loadSampleDataset} isLoading={loadingSample}>
              <PackagePlus style={{ width: 16, height: 16 }} />
              Load sample docs
            </Button>
          )}
          <Button onClick={() => (window.location.href = "/knowledge/upload")} className="btn-primary">
            <FileText style={{ width: 16, height: 16 }} />
            Upload document
          </Button>
        </div>
      </div>

      {/* Search & filter bar */}
      <Card variant="glass" style={{ padding: "var(--space-4)", marginBottom: "var(--space-6)" }}>
        <form onSubmit={handleSearch} className="flex justify-between items-center gap-4 flex-wrap" style={{ width: "100%" }}>
          <div className="flex-1" style={{ minWidth: "240px" }}>
            <Input
              type="text"
              placeholder="Search titles and tags…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              leftIcon={<Search style={{ width: 16, height: 16 }} />}
            />
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <Select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { value: "", label: "All source types" },
                ...Object.entries(SOURCE_TYPE_LABELS).map(([value, label]) => ({ value, label })),
              ]}
              style={{ width: "160px", height: "42px" }}
            />
            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { value: "", label: "All statuses" },
                { value: "APPROVED", label: "Approved" },
                { value: "PENDING_APPROVAL", label: "Pending review" },
                { value: "REJECTED", label: "Rejected" },
              ]}
              style={{ width: "150px", height: "42px" }}
            />
            <Button type="submit" className="btn-primary">
              Search
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="btn-icon"
              onClick={() => reload()}
              aria-label="Refresh"
            >
              <RefreshCw style={{ width: 16, height: 16 }} className={loading ? "animate-spin" : undefined} />
            </Button>
          </div>
        </form>
      </Card>

      {/* Grid */}
      {loading ? (
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: "var(--space-6)" }}>
          {[...Array(6)].map((_, i) => (
            <div key={i} className="skeleton" style={{ height: "180px", borderRadius: "var(--radius-lg)" }} />
          ))}
        </div>
      ) : documents.length === 0 ? (
        <EmptyState
          icon={<FileText style={{ width: 48, height: 48 }} />}
          title="No knowledge files found"
          message="Your organization's memory is empty. Upload SOPs, policy files or notes — or load the bundled sample dataset to explore Memora instantly."
          action={
            loadingSample
              ? undefined
              : { label: "Load sample dataset", onClick: loadSampleDataset }
          }
        />
      ) : (
        <>
          {loadingSample && (
            <div className="badge badge-secondary" style={{ padding: "var(--space-3)", marginBottom: "var(--space-4)", fontSize: "var(--text-xs)" }}>
              <PackagePlus style={{ width: 14, height: 14 }} /> Loading sample dataset…
            </div>
          )}
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: "var(--space-6)" }}>
            {documents.map((doc) => {
              const staleModel = data?.activeModel && doc.embeddingModel !== data.activeModel;
              return (
                <Card
                  key={doc.id}
                  variant="glass-interactive"
                  onClick={() => handleOpenDoc(doc)}
                  style={{ display: "flex", flexDirection: "column", padding: "var(--space-6)", cursor: "pointer", minHeight: "190px" }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "var(--space-3)", width: "100%" }}>
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      <Badge variant={SOURCE_BADGE[doc.sourceType] ?? "primary"}>{SOURCE_TYPE_LABELS[doc.sourceType] ?? doc.sourceType}</Badge>
                      {doc.status !== "APPROVED" && (
                        <Badge variant={doc.status === "PENDING_APPROVAL" ? "warning" : "danger"}>
                          {doc.status === "PENDING_APPROVAL" ? "Pending review" : "Rejected"}
                        </Badge>
                      )}
                      {staleModel && (
                        <span title={`Indexed with ${doc.embeddingModel ?? "an unknown model"} — re-index to make it semantically searchable`}>
                          <Badge variant="warning">
                            <AlertTriangle style={{ width: 10, height: 10 }} />
                            needs re-index
                          </Badge>
                        </span>
                      )}
                    </div>
                    {role !== "VIEWER" && (isAdmin || doc.uploadedBy?.email === session?.user?.email) && (
                      <button
                        type="button"
                        onClick={(e) => handleDelete(doc, e)}
                        className="btn-ghost"
                        style={{ padding: "4px", borderRadius: "var(--radius-sm)", color: "var(--text-muted)" }}
                        aria-label={`Delete ${doc.title}`}
                      >
                        <Trash2 style={{ width: 14, height: 14 }} />
                      </button>
                    )}
                  </div>

                  <h3
                    className="heading-4"
                    style={{
                      fontSize: "var(--text-base)",
                      fontWeight: 600,
                      marginBottom: "var(--space-2)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      flex: 1,
                    }}
                  >
                    {doc.title}
                  </h3>

                  <div style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "11px", color: "var(--text-muted)", marginTop: "auto" }}>
                    <div className="flex items-center gap-1">
                      <Calendar style={{ width: 12, height: 12 }} />
                      <span>Uploaded {relativeTime(doc.createdAt)}</span>
                      <span>·</span>
                      <span>{DEPARTMENT_LABELS[doc.department] ?? doc.department}</span>
                    </div>
                    <div>
                      {doc.chunkCount} chunks · by {doc.uploadedBy?.name || doc.uploadedBy?.email || "Former member"}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          {pagination && pagination.totalPages > 1 && (
            <div className="flex justify-center items-center gap-2" style={{ marginTop: "var(--space-10)" }}>
              <Button variant="secondary" disabled={page === 1} onClick={() => setPage((p) => Math.max(p - 1, 1))}>
                Previous
              </Button>
              <span className="text-secondary" style={{ fontSize: "var(--text-sm)" }}>
                Page {page} of {pagination.totalPages}
              </span>
              <Button variant="secondary" disabled={page === pagination.totalPages} onClick={() => setPage((p) => Math.min(p + 1, pagination.totalPages))}>
                Next
              </Button>
            </div>
          )}
        </>
      )}

      {/* Document viewer modal */}
      <Modal
        isOpen={selectedDoc !== null}
        onClose={() => setSelectedDoc(null)}
        title={selectedDoc?.title ?? "Document"}
        footer={
          <div className="flex gap-2">
            {selectedDoc?.content && (
              <Button
                variant="secondary"
                onClick={async () => {
                  await navigator.clipboard.writeText(selectedDoc.content);
                  setCopiedContent(true);
                  setTimeout(() => setCopiedContent(false), 1500);
                }}
              >
                {copiedContent ? <Check style={{ width: 14, height: 14 }} /> : <Copy style={{ width: 14, height: 14 }} />}
                {copiedContent ? "Copied" : "Copy text"}
              </Button>
            )}
            <Button onClick={() => setSelectedDoc(null)} className="btn-primary">
              Close viewer
            </Button>
          </div>
        }
      >
        {selectedDoc && (
          <div>
            <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", marginBottom: "var(--space-4)" }}>
              <Badge variant={SOURCE_BADGE[selectedDoc.sourceType] ?? "primary"}>
                {SOURCE_TYPE_LABELS[selectedDoc.sourceType] ?? selectedDoc.sourceType}
              </Badge>
              <Badge variant="secondary">{selectedDoc.chunkCount} chunks</Badge>
              {selectedDoc.department && <Badge variant="primary">{DEPARTMENT_LABELS[selectedDoc.department] ?? selectedDoc.department}</Badge>}
              {selectedDoc.status === "REJECTED" && <Badge variant="danger">Rejected</Badge>}
              {selectedDoc.tags.map((tag) => (
                <Badge key={tag} variant="success">
                  #{tag}
                </Badge>
              ))}
            </div>

            {selectedDoc.status === "REJECTED" && selectedDoc.rejectionReason && (
              <div className="badge badge-danger" style={{ padding: "var(--space-3)", width: "100%", marginBottom: "var(--space-4)", fontSize: "var(--text-xs)", justifyContent: "flex-start" }}>
                <AlertTriangle style={{ width: 14, height: 14 }} /> Reviewer note: {selectedDoc.rejectionReason}
              </div>
            )}

            {selectedDoc.autoValidationMeta?.warnings?.length ? (
              <div style={{ marginBottom: "var(--space-4)", fontSize: "var(--text-xs)", color: "var(--accent-warning)" }}>
                {selectedDoc.autoValidationMeta.warnings.map((w) => (
                  <div key={w} style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                    <AlertTriangle style={{ width: 12, height: 12, flexShrink: 0 }} /> {w}
                  </div>
                ))}
              </div>
            ) : null}

            <div
              className="glass"
              style={{
                padding: "var(--space-4)",
                borderRadius: "var(--radius-md)",
                maxHeight: "320px",
                overflowY: "auto",
                fontSize: "var(--text-sm)",
                lineHeight: "var(--leading-relaxed)",
                background: "var(--surface-sunken)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              {loadingDetail || !selectedDoc.content ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
                  {[...Array(5)].map((_, i) => (
                    <div key={i} className="skeleton" style={{ height: "14px", width: `${95 - i * 12}%` }} />
                  ))}
                </div>
              ) : (
                <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit" }}>{selectedDoc.content}</pre>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "var(--space-2)", fontSize: "var(--text-xs)", color: "var(--text-muted)", marginTop: "var(--space-4)" }}>
              <span>
                Uploaded by {selectedDoc.uploadedBy?.name || selectedDoc.uploadedBy?.email || "Former member"} · {relativeTime(selectedDoc.createdAt)}
                {selectedDoc.wordCount ? ` · ${selectedDoc.wordCount.toLocaleString()} words` : ""}
                {selectedDoc.pageCount ? ` · ${selectedDoc.pageCount} pages` : ""}
                {selectedDoc.fileSize ? ` · ${formatBytes(selectedDoc.fileSize)}` : ""}
              </span>
              <span>Indexed with {selectedDoc.embeddingModel ?? "—"}</span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
