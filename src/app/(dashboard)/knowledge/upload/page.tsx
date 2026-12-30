"use client";

// Upload page: file drag-and-drop or pasted text, with a live view of the ingestion
// pipeline (parse → validate → chunk → embed → index) streamed from the server.
import React, { useEffect, useRef, useState } from "react";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Input from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import Badge from "@/components/ui/Badge";
import { useSession } from "next-auth/react";
import {
  Upload,
  FileText,
  X,
  CheckCircle,
  AlertTriangle,
  Loader2,
  ClipboardPaste,
  Cpu,
} from "lucide-react";
import { MAX_UPLOAD_BYTES, MAX_PASTED_CHARS } from "@/lib/ai/config";

interface PipelineEvent {
  stage: "receiving" | "parsing" | "validating" | "chunking" | "embedding" | "indexing" | "done" | "error";
  message: string;
  data?: {
    id?: string;
    title?: string;
    status?: string;
    chunkCount?: number;
    qualityScore?: number;
    warnings?: string[];
    sensitiveDataDetected?: boolean;
    pageCount?: number | null;
    wordCount?: number;
    embeddingModel?: string;
  };
}

const STAGE_LABELS: Record<string, string> = {
  receiving: "Receiving",
  parsing: "Extracting text",
  validating: "Validating content",
  chunking: "Chunking",
  embedding: "Embedding vectors",
  indexing: "Indexing in database",
};

const ACCEPTED = [".pdf", ".docx", ".txt", ".md", ".csv", ".json"];
interface UploadTeam { id: string; name: string; projectName: string; department: string; }

export default function DocumentUploadPage() {
  const { data: session } = useSession();
  const role = (session?.user as { role?: string; department?: string } | undefined)?.role;
  const myDepartment = (session?.user as { department?: string } | undefined)?.department ?? "GENERAL";
  const isAdmin = role === "ADMIN";

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"file" | "paste">("file");
  const [file, setFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState("");

  const [title, setTitle] = useState("");
  const [tags, setTags] = useState("");
  const [sourceType, setSourceType] = useState("DOCUMENT");
  const [department, setDepartment] = useState(myDepartment);
  const [sharedWith, setSharedWith] = useState("ALL");
  const [teams, setTeams] = useState<UploadTeam[]>([]);
  const [teamsLoaded, setTeamsLoaded] = useState(false);
  const [teamsLoadError, setTeamsLoadError] = useState("");
  const [teamId, setTeamId] = useState("");
  const [teamIds, setTeamIds] = useState<string[]>([]);

  useEffect(() => {
    fetch("/api/teams").then(async (res) => {
      if (!res.ok) throw new Error(`Team list request failed (${res.status}).`);
      return res.json();
    }).then((data) => {
      const approved = (data.teams ?? []).filter((team: UploadTeam & { status: string }) => team.status === "APPROVED");
      setTeams(approved);
      setTeamsLoadError("");
      if (!isAdmin && approved.length) {
        setTeamId(approved[0].id);
        setDepartment(approved[0].department);
      }
    }).catch((err: unknown) => {
      setTeams([]);
      setTeamsLoadError(err instanceof Error ? err.message : "Could not load approved teams.");
    }).finally(() => setTeamsLoaded(true));
  }, [isAdmin]);

  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [events, setEvents] = useState<PipelineEvent[]>([]);
  const [error, setError] = useState("");

  const resetForm = () => {
    setFile(null);
    setPastedText("");
    setTitle("");
    setTags("");
    setSourceType("DOCUMENT");
    setEvents([]);
    setError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const acceptFile = (selected: File) => {
    setError("");
    setEvents([]);
    const extension = selected.name.split(".").pop()?.toLowerCase() ?? "";
    if (!ACCEPTED.includes(`.${extension}`)) {
      setError(`Unsupported file type ".${extension}". Supported: PDF, DOCX, TXT, MD, CSV, JSON.`);
      return;
    }
    if (selected.size > MAX_UPLOAD_BYTES) {
      setError("File is too large. The maximum size is 10 MB.");
      return;
    }
    setFile(selected);
    setTitle(selected.name.replace(/\.[^/.]+$/, ""));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploading) return;
    if (mode === "file" && !file) return;
    if (mode === "paste" && pastedText.trim().length < 15) {
      setError("Pasted text is too short — write at least a sentence or two.");
      return;
    }
    if (isAdmin && sharedWith !== "ALL" && sharedWith !== "ADMIN_ONLY" && teamsLoadError) {
      setError("Could not load teams for this department. Refresh the page and try again before uploading.");
      return;
    }

    setIsUploading(true);
    setEvents([]);
    setError("");

    const formData = new FormData();
    formData.append("title", title.trim());
    formData.append("sourceType", sourceType);
    formData.append("department", department);
    if (isAdmin) formData.append("sharedWith", sharedWith);
    if (teamId) formData.append("teamId", teamId);
    if (isAdmin) formData.append("teamIds", JSON.stringify(teamIds));
    formData.append("tags", tags);
    if (mode === "file" && file) {
      formData.append("file", file);
    } else {
      formData.append("text", pastedText);
    }

    try {
      const response = await fetch("/api/documents/upload", { method: "POST", body: formData });
      if (!response.ok) {
        const json = await response.json().catch(() => ({}));
        throw new Error(json.error ?? "Upload failed");
      }
      if (!response.body) throw new Error("Streaming is not supported in this browser.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const event = JSON.parse(line) as PipelineEvent;
            setEvents((prev) => [...prev, event]);
            if (event.stage === "error") setError(event.message);
          } catch {
            // partial line — handled by the buffer
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred.");
    } finally {
      setIsUploading(false);
    }
  };

  const doneEvent = events.find((e) => e.stage === "done");
  const visibleStages = events.filter((e) => e.stage !== "done" && e.stage !== "error");

  return (
    <div style={{ maxWidth: "720px", margin: "0 auto" }}>
      <div style={{ marginBottom: "var(--space-8)" }}>
        <h1 className="heading-3" style={{ marginBottom: "var(--space-2)" }}>
          Teach Memora
        </h1>
        <p className="text-secondary">
          Upload documents, SOPs, email exports or notes to build your team&apos;s collective memory.
        </p>
      </div>

      <Card variant="glass" style={{ padding: "var(--space-8)" }}>
        {/* Mode switch */}
        <div className="flex gap-2" style={{ marginBottom: "var(--space-6)" }}>
          <button
            type="button"
            onClick={() => { setMode("file"); setError(""); }}
            className={mode === "file" ? "badge badge-primary" : "badge badge-secondary"}
            style={{ padding: "var(--space-2) var(--space-4)", cursor: "pointer", fontSize: "var(--text-xs)" }}
          >
            <Upload style={{ width: 12, height: 12, marginRight: 4 }} /> Upload a file
          </button>
          <button
            type="button"
            onClick={() => { setMode("paste"); setError(""); }}
            className={mode === "paste" ? "badge badge-primary" : "badge badge-secondary"}
            style={{ padding: "var(--space-2) var(--space-4)", cursor: "pointer", fontSize: "var(--text-xs)" }}
          >
            <ClipboardPaste style={{ width: 12, height: 12, marginRight: 4 }} /> Paste text
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
          {/* Drop zone / pasted text */}
          {mode === "file" ? (
            !file ? (
              <div
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => { e.preventDefault(); setIsDragging(false); if (e.dataTransfer.files[0]) acceptFile(e.dataTransfer.files[0]); }}
                onClick={() => fileInputRef.current?.click()}
                style={{
                  border: isDragging ? "2px dashed var(--accent-primary)" : "2px dashed var(--border-subtle)",
                  borderRadius: "var(--radius-lg)",
                  padding: "var(--space-12) var(--space-6)",
                  textAlign: "center",
                  cursor: "pointer",
                  background: isDragging ? "var(--accent-primary-subtle)" : "var(--surface-subtle)",
                  transition: "all var(--transition-base)",
                }}
                className="card-interactive"
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={(e) => e.target.files?.[0] && acceptFile(e.target.files[0])}
                  accept={ACCEPTED.join(",")}
                  style={{ display: "none" }}
                />
                <Upload
                  style={{
                    width: 48,
                    height: 48,
                    color: isDragging ? "var(--accent-primary)" : "var(--text-muted)",
                    margin: "0 auto var(--space-4) auto",
                  }}
                />
                <h3 className="heading-4" style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-1)" }}>
                  Drag &amp; drop a file here
                </h3>
                <p className="text-secondary" style={{ fontSize: "var(--text-xs)" }}>
                  PDF, DOCX, TXT, MD, CSV or JSON — up to 10 MB
                </p>
              </div>
            ) : (
              <div
                className="glass"
                style={{
                  borderRadius: "var(--radius-lg)",
                  padding: "var(--space-4) var(--space-6)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  border: "1px solid var(--border-glow)",
                }}
              >
                <div className="flex items-center gap-3">
                  <div style={{ background: "var(--accent-primary-subtle)", padding: "var(--space-2)", borderRadius: "var(--radius-sm)", color: "var(--accent-primary)", display: "flex" }}>
                    <FileText style={{ width: 24, height: 24 }} />
                  </div>
                  <div>
                    <div style={{ fontSize: "var(--text-sm)", fontWeight: 600, maxWidth: "380px", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {file.name}
                    </div>
                    <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>
                      {(file.size / 1024 / 1024).toFixed(2)} MB
                    </div>
                  </div>
                </div>
                <button type="button" onClick={() => { setFile(null); setTitle(""); }} className="btn-ghost btn-icon" style={{ color: "var(--text-muted)" }} aria-label="Remove file">
                  <X style={{ width: 18, height: 18 }} />
                </button>
              </div>
            )
          ) : (
            <div className="flex flex-col gap-1">
              <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>
                Paste the content (email thread, chat export, meeting notes…)
              </label>
              <textarea
                className="input"
                rows={8}
                maxLength={MAX_PASTED_CHARS}
                placeholder={"From: ops@company.com\nSubject: Q3 vendor renewals\n\nThe renewal process starts 60 days before expiry…"}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                style={{ resize: "vertical", fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", lineHeight: 1.6 }}
              />
              <span style={{ fontSize: "10px", color: "var(--text-muted)" }}>
                {pastedText.length.toLocaleString()} / {MAX_PASTED_CHARS.toLocaleString()} characters
              </span>
            </div>
          )}

          {/* Metadata fields */}
          <div className="flex flex-col gap-4 animate-fade-in">
            <div className="flex flex-col gap-1">
              <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>Title</label>
              <Input
                type="text"
                placeholder="e.g. Vendor Renewal Process — Q3 2026"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                maxLength={200}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-4)" }}>
              <div className="flex flex-col gap-1">
                <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>Source type</label>
                <Select
                  value={sourceType}
                  onChange={(e) => setSourceType(e.target.value)}
                  options={[
                    { value: "DOCUMENT", label: "SOP / Manual document" },
                    { value: "EMAIL", label: "Email thread" },
                    { value: "CHAT", label: "Chat export" },
                    { value: "MEETING_NOTES", label: "Meeting notes" },
                    { value: "MANUAL_ENTRY", label: "Manual entry" },
                  ]}
                  style={{ height: "44px" }}
                />
              </div>
              {!isAdmin && <div className="flex flex-col gap-1">
                <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>Team / project</label>
                <Select
                  value={teamId}
                  onChange={(e) => {
                    setTeamId(e.target.value);
                    const selected = teams.find((team) => team.id === e.target.value);
                    if (selected) setDepartment(selected.department);
                  }}
                  options={[...(isAdmin ? [{ value: "", label: "Workspace admin only (no team)" }] : []), ...teams.map((team) => ({ value: team.id, label: `${team.projectName || team.name} · ${team.name}` }))]}
                  required={!isAdmin}
                  style={{ height: "44px" }}
                />
              </div>}
              {!isAdmin && <div className="flex flex-col gap-1">
                <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>
                  Department
                </label>
                <Select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  disabled={!isAdmin || Boolean(teamId)}
                  options={[
                    { value: "GENERAL", label: "General" },
                    { value: "ENGINEERING", label: "Engineering" },
                    { value: "HR", label: "HR" },
                    { value: "FINANCE", label: "Finance" },
                    { value: "OPERATIONS", label: "Operations" },
                    { value: "SALES", label: "Sales" },
                    { value: "LEGAL", label: "Legal" },
                  ]}
                  style={{ height: "44px" }}
                />
              </div>}
              {isAdmin && <div className="flex flex-col gap-3" style={{ gridColumn: "1 / -1" }}>
                <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>Department</label>
                <Select
                  value={sharedWith}
                  onChange={(e) => {
                    const nextSharedWith = e.target.value;
                    setSharedWith(nextSharedWith);
                    setDepartment(nextSharedWith === "ALL" || nextSharedWith === "ADMIN_ONLY" ? "GENERAL" : nextSharedWith);
                    setTeamIds(nextSharedWith === "ALL" || nextSharedWith === "ADMIN_ONLY"
                      ? []
                      : teams.filter((team) => team.department === nextSharedWith).map((team) => team.id));
                  }}
                  disabled={!teamsLoaded}
                  options={[
                    { value: "ADMIN_ONLY", label: "Admin only" },
                    { value: "ALL", label: "All departments" },
                    { value: "GENERAL", label: "General" },
                    { value: "ENGINEERING", label: "Engineering" },
                    { value: "HR", label: "Human Resources" },
                    { value: "FINANCE", label: "Finance" },
                    { value: "OPERATIONS", label: "Operations" },
                    { value: "SALES", label: "Sales" },
                    { value: "LEGAL", label: "Legal" },
                  ]}
                  style={{ height: "44px" }}
                />
                <div className="flex flex-col gap-2" style={{ padding: "12px", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-md)" }}>
                  <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>Teams</label>
                  {!teamsLoaded && <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>Loading approved teams…</span>}
                  {teamsLoaded && teamsLoadError && <span role="alert" style={{ fontSize: "11px", color: "var(--accent-danger, #ef4444)" }}>{teamsLoadError} Refresh the page to try again.</span>}
                  {teamsLoaded && !teamsLoadError && sharedWith === "ALL" && <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>Choose a department above to view and select its teams. “All departments” shares with all departments.</span>}
                  {teamsLoaded && !teamsLoadError && sharedWith === "ADMIN_ONLY" && <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>Admin-only sharing is selected; no team access will be granted.</span>}
                  {teamsLoaded && !teamsLoadError && sharedWith !== "ALL" && sharedWith !== "ADMIN_ONLY" && (() => {
                  const departmentTeams = teams.filter((team) => team.department === sharedWith);
                  if (!departmentTeams.length) {
                    return <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>No approved teams in this department. The document will be available to all members of the department.</span>;
                  }
                  return (
                    <div className="flex flex-col gap-2">
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                        <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>Teams in {sharedWith}</label>
                        <div className="flex gap-2">
                          <button type="button" className="btn-ghost" style={{ fontSize: 11 }} onClick={() => setTeamIds(departmentTeams.map((team) => team.id))}>Select all</button>
                          <button type="button" className="btn-ghost" style={{ fontSize: 11 }} onClick={() => setTeamIds([])}>Clear</button>
                        </div>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
                        {departmentTeams.map((team) => (
                          <label key={team.id} className="card-interactive" style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-md)", cursor: "pointer" }}>
                            <input
                              type="checkbox"
                              checked={teamIds.includes(team.id)}
                              onChange={(event) => setTeamIds((current) => event.target.checked ? [...current, team.id] : current.filter((id) => id !== team.id))}
                            />
                            <span style={{ fontSize: "var(--text-xs)" }}>{team.projectName || team.name} · {team.name}</span>
                          </label>
                        ))}
                      </div>
                      <span style={{ fontSize: "10px", color: "var(--text-muted)" }}>
                        Only checked teams can access this document. If no team is checked, only workspace admins can access it.
                      </span>
                    </div>
                  );
                })()}
                </div>
                {sharedWith === "ALL" && <span style={{ fontSize: "10px", color: "var(--text-muted)" }}>Available to members of every department. Workspace admins always have access.</span>}
                {sharedWith === "ADMIN_ONLY" && <span style={{ fontSize: "10px", color: "var(--text-muted)" }}>Only workspace admins can view or search this document.</span>}
              </div>}
            </div>

            <div className="flex flex-col gap-1">
              <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>
                Tags (comma-separated, optional)
              </label>
              <Input
                type="text"
                placeholder="e.g. engineering, onboarding, stripe"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
              />
            </div>

            <Button type="submit" className="btn-primary w-full" isLoading={isUploading}>
              {isUploading ? "Processing…" : "Ingest into organizational memory"}
            </Button>
          </div>
        </form>

        {/* Error banner */}
        {error && (
          <div
            className="badge badge-danger flex items-center gap-2"
            style={{ padding: "var(--space-4)", borderRadius: "var(--radius-md)", marginTop: "var(--space-6)", width: "100%", fontSize: "var(--text-sm)" }}
            role="alert"
          >
            <AlertTriangle style={{ width: 16, height: 16, flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        {/* Live pipeline */}
        {visibleStages.length > 0 && (
          <div style={{ marginTop: "var(--space-6)" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
              {Object.entries(STAGE_LABELS).map(([stage, label]) => {
                const event = visibleStages.find((e) => e.stage === stage);
                const stageIdx = Object.keys(STAGE_LABELS).indexOf(stage);
                const currentIdx = visibleStages.length - 1;
                const isDone = Boolean(event) || stageIdx < currentIdx;
                const isCurrent = Boolean(event) && !doneEvent;
                if (!isDone && !isCurrent) return null;
                return (
                  <div key={stage} className="flex items-center gap-2" style={{ fontSize: "var(--text-sm)" }}>
                    {isDone ? (
                      <CheckCircle style={{ width: 15, height: 15, color: "var(--accent-success)" }} />
                    ) : (
                      <Loader2 className="animate-spin" style={{ width: 15, height: 15, color: "var(--accent-primary)" }} />
                    )}
                    <span style={{ color: isDone ? "var(--text-secondary)" : "var(--text-primary)" }}>{label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Success summary */}
        {doneEvent && (
          <div
            className="glass animate-fade-in-up"
            style={{
              marginTop: "var(--space-6)",
              padding: "var(--space-6)",
              borderRadius: "var(--radius-lg)",
              border: "1px solid hsla(160, 80%, 55%, 0.25)",
            }}
          >
            <div className="flex items-center gap-2" style={{ marginBottom: "var(--space-3)" }}>
              <CheckCircle style={{ width: 18, height: 18, color: "var(--accent-success)" }} />
              <strong style={{ fontSize: "var(--text-sm)" }}>{doneEvent.message}</strong>
            </div>
            {doneEvent.data && (
              <div className="flex gap-2 flex-wrap" style={{ marginBottom: doneEvent.data.warnings?.length ? "var(--space-3)" : 0 }}>
                <Badge variant="success">{doneEvent.data.chunkCount} chunks indexed</Badge>
                <Badge variant={doneEvent.data.status === "APPROVED" ? "primary" : "warning"}>
                  {doneEvent.data.status === "APPROVED" ? "Searchable now" : "Awaiting admin review"}
                </Badge>
                <Badge variant="secondary">Quality {doneEvent.data.qualityScore}/100</Badge>
                {doneEvent.data.wordCount ? <Badge variant="secondary">{doneEvent.data.wordCount.toLocaleString()} words</Badge> : null}
                {doneEvent.data.pageCount ? <Badge variant="secondary">{doneEvent.data.pageCount} pages</Badge> : null}
                <Badge variant="primary" title="Embedding model used">
                  <Cpu style={{ width: 10, height: 10 }} /> {doneEvent.data.embeddingModel}
                </Badge>
              </div>
            )}
            {doneEvent.data?.warnings?.length ? (
              <div style={{ fontSize: "var(--text-xs)", color: "var(--accent-warning)", display: "flex", flexDirection: "column", gap: "3px" }}>
                {doneEvent.data.warnings.map((w) => (
                  <span key={w} className="flex items-center gap-1">
                    <AlertTriangle style={{ width: 11, height: 11 }} /> {w}
                  </span>
                ))}
              </div>
            ) : null}
            <div className="flex gap-2" style={{ marginTop: "var(--space-4)" }}>
              <Button variant="secondary" className="btn-sm" onClick={resetForm}>
                Upload another
              </Button>
              <Button variant="ghost" className="btn-sm" onClick={() => (window.location.href = "/chat")}>
                Ask about it in chat →
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
