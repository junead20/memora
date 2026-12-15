"use client";

// Settings: profile, password (invalidates all sessions), org ingestion config (admin),
// and a live view of the AI/vector stack with one-click re-indexing.
import React, { useState } from "react";
import Card from "@/components/ui/Card";
import Input from "@/components/ui/Input";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/Confirm";
import { useSession } from "next-auth/react";
import { signOut } from "next-auth/react";
import { useApi } from "@/hooks/useApi";
import {
  Settings as SettingsIcon,
  Sliders,
  KeyRound,
  Cpu,
  RefreshCw,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  User,
  Mail,
  Trash2,
} from "lucide-react";

interface SettingsData {
  profile: { name: string | null; email: string; role: string; department: string };
  org: { name: string; chunkSize: number; chunkOverlap: number; autoApprove: boolean; gmailSmtpConfigured: boolean; gmailSmtpEmail: string | null } | null;
  system: {
    database: { status: string; version: string };
    embedding: { provider: string; model: string; dims: number };
    chat: { mode: string; model: string };
    vectorEngine: { pgvector: boolean; hnswIndex: boolean; mode: string };
    staleDocuments: number;
  };
  capabilities: { orgSettings: boolean; analytics: boolean };
}

export default function SettingsPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const { update: refreshSession } = useSession();

  // Server data + a derived "edit" overlay: fields keep the server value until the
  // user types, so no state-sync effect is needed.
  const { data, reload } = useApi<SettingsData>("/api/settings");
  const loading = data === null;

  // profile (null = unchanged, show server value)
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  // password
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  // org
  const [chunkSizeDraft, setChunkSizeDraft] = useState<number | null>(null);
  const [chunkOverlapDraft, setChunkOverlapDraft] = useState<number | null>(null);
  const [autoApproveDraft, setAutoApproveDraft] = useState<boolean | null>(null);
  const [savingOrg, setSavingOrg] = useState(false);
  const [gmailEmailDraft, setGmailEmailDraft] = useState<string | null>(null);
  const [gmailAppPassword, setGmailAppPassword] = useState("");
  const [savingEmailSettings, setSavingEmailSettings] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);
  const [testRecipientEmail, setTestRecipientEmail] = useState("");
  const [showDeleteWorkspaceForm, setShowDeleteWorkspaceForm] = useState(false);
  const [workspaceNameConfirmation, setWorkspaceNameConfirmation] = useState("");
  const [deleteWorkspacePassword, setDeleteWorkspacePassword] = useState("");
  const [deletingWorkspace, setDeletingWorkspace] = useState(false);
  const [reindexing, setReindexing] = useState(false);

  const name = nameDraft ?? data?.profile.name ?? "";
  const chunkSize = String(chunkSizeDraft ?? data?.org?.chunkSize ?? 1000);
  const chunkOverlap = String(chunkOverlapDraft ?? data?.org?.chunkOverlap ?? 150);
  const autoApprove = autoApproveDraft ?? data?.org?.autoApprove ?? true;
  const gmailEmail = gmailEmailDraft ?? data?.org?.gmailSmtpEmail ?? "";

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "profile", name }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Save failed");
      toast.success("Profile updated");
      setNameDraft(null);
      refreshSession();
      reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error("The two new passwords don't match.");
      return;
    }
    const ok = await confirm({
      title: "Change password?",
      message: "Every signed-in session (including this one) will be signed out. You'll sign in again with the new password.",
      confirmLabel: "Change & sign out",
    });
    if (!ok) return;

    setSavingPassword(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "password", currentPassword, newPassword }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Password change failed");
      toast.success("Password updated — signing you out…");
      await signOut({ callbackUrl: "/login" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Password change failed");
      setSavingPassword(false);
    }
  };

  const saveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingOrg(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "org",
          chunkSize: parseInt(chunkSize, 10),
          chunkOverlap: parseInt(chunkOverlap, 10),
          autoApprove,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Save failed");
      toast.success("Ingestion settings saved — applies to new uploads");
      setChunkSizeDraft(null);
      setChunkOverlapDraft(null);
      setAutoApproveDraft(null);
      reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    } finally {
      setSavingOrg(false);
    }
  };

  const saveEmailSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEmailSettings(true);
    try {
      const res = await fetch("/api/settings/email", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(gmailEmail.trim() ? { gmailEmail: gmailEmail.trim() } : {}),
          ...(gmailAppPassword.trim() ? { appPassword: gmailAppPassword.trim() } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not save email settings");
      toast.success("Workspace Gmail settings saved");
      setGmailAppPassword("");
      setGmailEmailDraft(null);
      reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save email settings");
    } finally {
      setSavingEmailSettings(false);
    }
  };

  const clearEmailSettings = async () => {
    const ok = await confirm({
      title: "Remove workspace email settings?",
      message: "Password reset emails will stop sending for this organization until an admin configures them again.",
      confirmLabel: "Remove settings",
    });
    if (!ok) return;
    setSavingEmailSettings(true);
    try {
      const res = await fetch("/api/settings/email", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clear: true }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not remove email settings");
      toast.success("Workspace email settings removed");
      setGmailAppPassword("");
      setGmailEmailDraft(null);
      reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not remove email settings");
    } finally {
      setSavingEmailSettings(false);
    }
  };

  const sendTestEmail = async () => {
    if (!testRecipientEmail.trim()) {
      toast.error("Enter the recipient address to test first.");
      return;
    }
    setTestingEmail(true);
    try {
      const res = await fetch("/api/settings/email/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipientEmail: testRecipientEmail.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Test email failed");
      toast.success(json.message ?? "Test email sent. Check Inbox and Spam.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Test email failed");
    } finally {
      setTestingEmail(false);
    }
  };

  const deleteWorkspace = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setDeletingWorkspace(true);
    try {
      const res = await fetch("/api/settings/workspace", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmationName: workspaceNameConfirmation, password: deleteWorkspacePassword }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not delete workspace");
      await signOut({ callbackUrl: "/" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete workspace");
      setDeletingWorkspace(false);
    }
  };

  const runReindex = async () => {
    setReindexing(true);
    try {
      const res = await fetch("/api/documents/reindex", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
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
    return <div className="skeleton" style={{ height: "400px", borderRadius: "var(--radius-lg)" }} />;
  }

  const isAdmin = data.capabilities.orgSettings;

  return (
    <div style={{ maxWidth: "760px", margin: "0 auto" }} className="flex flex-col gap-6">
      <div>
        <h1 className="heading-3" style={{ marginBottom: "var(--space-2)" }}>Settings</h1>
        <p className="text-secondary">Your account, workspace ingestion behavior, and system status.</p>
      </div>

      {/* Profile */}
      <Card variant="glass" style={{ padding: "var(--space-6)" }}>
        <h3 className="heading-4" style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-4)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
          <User style={{ width: 18, height: 18, color: "var(--accent-primary)" }} />
          Profile
        </h3>
        <form onSubmit={saveProfile} className="flex flex-col gap-4">
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-4)" }}>
            <div className="flex flex-col gap-1">
              <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>Display name</label>
              <Input type="text" value={name} onChange={(e) => setNameDraft(e.target.value)} maxLength={80} required />
            </div>
            <div className="flex flex-col gap-1">
              <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>Email</label>
              <Input type="email" value={data.profile.email} disabled style={{ opacity: 0.6 }} />
            </div>
          </div>
          <div className="flex gap-2 items-center">
            <Badge variant={data.profile.role === "ADMIN" ? "danger" : "primary"}>{data.profile.role}</Badge>
            <Badge variant="secondary">{data.profile.department}</Badge>
            <Badge variant="success">{data.org?.name ?? "Workspace"}</Badge>
          </div>
          <Button type="submit" className="btn-primary btn-sm" isLoading={savingProfile} style={{ alignSelf: "flex-start", justifyContent: "center" }}>
            Save profile
          </Button>
        </form>
      </Card>

      {/* Password */}
      <Card variant="glass" style={{ padding: "var(--space-6)" }}>
        <h3 className="heading-4" style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-1)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
          <KeyRound style={{ width: 18, height: 18, color: "var(--accent-warning)" }} />
          Password
        </h3>
        <p className="text-secondary" style={{ fontSize: "var(--text-xs)", marginBottom: "var(--space-4)" }}>
          Changing your password signs out every session for security.
        </p>
        <form onSubmit={savePassword} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>Current password</label>
            <Input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required autoComplete="current-password" />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-4)" }}>
            <div className="flex flex-col gap-1">
              <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>New password (min 8, letter + number)</label>
              <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={8} autoComplete="new-password" />
            </div>
            <div className="flex flex-col gap-1">
              <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>Confirm new password</label>
              <Input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required minLength={8} autoComplete="new-password" />
            </div>
          </div>
          <Button type="submit" variant="secondary" className="btn-sm" isLoading={savingPassword} style={{ alignSelf: "flex-start", justifyContent: "center" }}>
            Update password
          </Button>
        </form>
      </Card>

      {/* Org ingestion settings (admin) */}
      {isAdmin && data.org && (
        <Card variant="glass" style={{ padding: "var(--space-6)" }}>
          <h3 className="heading-4" style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-4)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
            <Sliders style={{ width: 18, height: 18, color: "var(--accent-primary)" }} />
            Ingestion settings — {data.org.name}
          </h3>
          <form onSubmit={saveOrg} className="flex flex-col gap-4">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-4)" }}>
              <div className="flex flex-col gap-1">
                <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>Chunk size (characters, 400–4000)</label>
                <Input type="number" min={400} max={4000} value={chunkSize} onChange={(e) => setChunkSizeDraft(Number(e.target.value))} />
              </div>
              <div className="flex flex-col gap-1">
                <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>Chunk overlap (0–50% of size)</label>
                <Input type="number" min={0} max={2000} value={chunkOverlap} onChange={(e) => setChunkOverlapDraft(Number(e.target.value))} />
              </div>
            </div>
            <label className="flex items-center gap-2" style={{ fontSize: "var(--text-sm)", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={autoApprove}
                onChange={(e) => setAutoApproveDraft(e.target.checked)}
                style={{ width: 16, height: 16, accentColor: "var(--accent-primary)", cursor: "pointer" }}
              />
              Auto-approve member uploads that pass the content scan
            </label>
            <p className="text-secondary" style={{ fontSize: "11px" }}>
              Larger chunks keep more context per citation; smaller chunks give sharper matches. Settings apply to new uploads —
              use “Re-index” below to retro-apply via re-chunk-free re-embedding.
            </p>
            <Button type="submit" className="btn-primary btn-sm" isLoading={savingOrg} style={{ alignSelf: "flex-start", justifyContent: "center" }}>
              Save ingestion settings
            </Button>
          </form>
        </Card>
      )}

      {/* Per-workspace password reset email settings (admin only) */}
      {isAdmin && data.org && (
        <Card variant="glass" style={{ padding: "var(--space-6)" }}>
          <h3 className="heading-4" style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-2)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
            <Mail style={{ width: 18, height: 18, color: "var(--accent-primary)" }} />
            Password reset email
          </h3>
          <p className="text-secondary" style={{ fontSize: "var(--text-xs)", marginBottom: "var(--space-4)" }}>
            {data.org.gmailSmtpConfigured
              ? `Configured to send from ${data.org.gmailSmtpEmail}. The Google App Password is stored encrypted and cannot be viewed here.`
              : "Connect this organization’s Gmail account. Its address will send password reset emails to the organization’s members."}
          </p>
          <form onSubmit={saveEmailSettings} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>Gmail address used to send email</label>
              <Input
                type="email"
                autoComplete="email"
                placeholder="helloboss655@gmail.com"
                value={gmailEmail}
                onChange={(event) => setGmailEmailDraft(event.target.value)}
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>Google App Password</label>
              <Input
                type="password"
                autoComplete="new-password"
                placeholder={data.org.gmailSmtpConfigured ? "Saved securely — enter a new App Password only to replace it" : "16-character App Password"}
                value={gmailAppPassword}
                onChange={(event) => setGmailAppPassword(event.target.value)}
                minLength={12}
                maxLength={64}
              />
            </div>
            <p className="text-secondary" style={{ fontSize: "11px" }}>
              Create an <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer" style={{ color: "var(--accent-primary)" }}>Google App Password</a> for the Gmail account above. 2-Step Verification must be on. Enter that App Password, not the Gmail sign-in password. The website checks the SMTP login before saving.
            </p>
            <p className="text-secondary" style={{ fontSize: "11px" }}>
              The server also needs EMAIL_CREDENTIALS_ENCRYPTION_KEY set before an admin can save credentials. Generate one with <code>{"node -e \"console.log(require('crypto').randomBytes(32).toString('base64'))\""}</code> and keep it stable.
            </p>
            <div className="flex gap-2 items-center">
              <Button type="submit" className="btn-primary btn-sm" isLoading={savingEmailSettings} style={{ justifyContent: "center" }}>
                Save email settings
              </Button>
              {data.org.gmailSmtpConfigured && <>
                <Button type="button" variant="secondary" className="btn-sm" isLoading={savingEmailSettings} onClick={clearEmailSettings}>
                  Remove configuration
                </Button>
              </>}
            </div>
            {data.org.gmailSmtpConfigured && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "var(--space-3)", alignItems: "end" }}>
                <div className="flex flex-col gap-1">
                  <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>Test delivery to</label>
                  <Input type="email" value={testRecipientEmail} onChange={(event) => setTestRecipientEmail(event.target.value)} placeholder="member@organization.com" />
                </div>
                <Button type="button" variant="secondary" className="btn-sm" isLoading={testingEmail} onClick={sendTestEmail}>
                  Send test email
                </Button>
              </div>
            )}
          </form>
        </Card>
      )}

      {/* Permanent workspace deletion (admin only) */}
      {isAdmin && data.org && (
        <Card variant="glass" style={{ padding: "var(--space-6)", border: "1px solid var(--accent-danger)" }}>
          <h3 className="heading-4" style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-2)", display: "flex", alignItems: "center", gap: "var(--space-2)", color: "var(--accent-danger)" }}>
            <Trash2 style={{ width: 18, height: 18 }} />
            Delete workspace
          </h3>
          <p className="text-secondary" style={{ fontSize: "var(--text-sm)", marginBottom: "var(--space-4)" }}>
            Permanently deletes <strong>{data.org.name}</strong>, all member accounts, teams, documents, conversations, requests, and workspace settings. This cannot be undone.
          </p>
          {!showDeleteWorkspaceForm ? (
            <Button type="button" variant="danger" className="btn-sm" onClick={() => setShowDeleteWorkspaceForm(true)}>
              Delete this workspace
            </Button>
          ) : (
            <form onSubmit={deleteWorkspace} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>Type the workspace name to confirm</label>
                <Input value={workspaceNameConfirmation} onChange={(event) => setWorkspaceNameConfirmation(event.target.value)} placeholder={data.org.name} required autoComplete="off" />
              </div>
              <div className="flex flex-col gap-1">
                <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>Enter your current password</label>
                <Input type="password" value={deleteWorkspacePassword} onChange={(event) => setDeleteWorkspacePassword(event.target.value)} required autoComplete="current-password" />
              </div>
              <div className="flex gap-2">
                <Button type="submit" variant="danger" className="btn-sm" isLoading={deletingWorkspace}>
                  Permanently delete workspace
                </Button>
                <Button type="button" variant="ghost" className="btn-sm" disabled={deletingWorkspace} onClick={() => {
                  setShowDeleteWorkspaceForm(false);
                  setWorkspaceNameConfirmation("");
                  setDeleteWorkspacePassword("");
                }}>
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </Card>
      )}

      {/* System status */}
      <Card variant="glass" style={{ padding: "var(--space-6)" }}>
        <h3 className="heading-4" style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-4)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
          <SettingsIcon style={{ width: 18, height: 18, color: "var(--accent-secondary)" }} />
          System status
        </h3>
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)", fontSize: "var(--text-sm)" }}>
          {[
            { label: "Database", ok: data.system.database.status === "connected", value: `PostgreSQL ${data.system.database.version.split(" ")[0]}` },
            {
              label: "Vector engine",
              ok: true,
              value:
                data.system.vectorEngine.mode === "pgvector-index"
                  ? "pgvector HNSW index (ANN)"
                  : data.system.vectorEngine.mode === "pgvector-exact"
                    ? "pgvector exact scan"
                    : "In-process exact search",
              hint: data.system.vectorEngine.pgvector
                ? undefined
                : "Install the pgvector extension and restart — the index is created automatically. Until then, search is exact but runs in the app process.",
            },
            { label: "Embeddings", ok: true, value: `${data.system.embedding.provider === "openai" ? "OpenAI" : "Local hashing model"} · ${data.system.embedding.model} (${data.system.embedding.dims}d)` },
            {
              label: "Answer generation",
              ok: data.system.chat.mode === "gpt-4o",
              value: data.system.chat.mode === "gpt-4o" ? `GPT-4o (${data.system.chat.model})` : "Extractive fallback — set OPENAI_API_KEY to enable synthesis",
            },
          ].map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-3">
              <span className="text-secondary" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                {row.ok ? <CheckCircle2 style={{ width: 13, height: 13, color: "var(--accent-success)" }} /> : <XCircle style={{ width: 13, height: 13, color: "var(--accent-warning)" }} />}
                {row.label}
              </span>
              <span style={{ fontWeight: 600, textAlign: "right", fontSize: "var(--text-xs)" }} title={row.hint}>
                {row.value}
              </span>
            </div>
          ))}

          {isAdmin && data.system.staleDocuments > 0 && (
            <div
              className="badge badge-warning"
              style={{ padding: "var(--space-3)", fontSize: "var(--text-xs)", justifyContent: "flex-start", marginTop: "var(--space-2)" }}
            >
              <RefreshCw style={{ width: 13, height: 13 }} />
              {data.system.staleDocuments} document(s) were embedded with a different model and are excluded from semantic search.
            </div>
          )}

          {isAdmin && (
            <Button
              variant="secondary"
              className="btn-sm"
              isLoading={reindexing}
              onClick={runReindex}
              style={{ alignSelf: "flex-start", justifyContent: "center", marginTop: "var(--space-2)" }}
            >
              <Cpu style={{ width: 14, height: 14, marginRight: 6 }} />
              Re-index all documents ({data.system.staleDocuments} pending)
            </Button>
          )}
        </div>
      </Card>

      {/* Security notes */}
      <Card variant="glass" style={{ padding: "var(--space-6)" }}>
        <h3 className="heading-4" style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-3)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
          <ShieldCheck style={{ width: 18, height: 18, color: "var(--accent-success)" }} />
          How your data is protected
        </h3>
        <ul style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", display: "flex", flexDirection: "column", gap: "6px", listStyle: "none" }}>
          <li>• Sessions are encrypted JWTs; roles and workspace membership are re-verified against the database on every request.</li>
          <li>• Passwords use bcrypt (cost 12) and are never logged or stored in plaintext.</li>
          <li>• Retrieval is scoped inside the SQL query: organization, approval status and department — an unauthorized chunk can never be returned.</li>
          <li>• Uploads pass an automated scan for secrets and PII before entering memory; flagged documents require admin review.</li>
          <li>• All admin actions (approvals, invites, deletions) are recorded in the audit trail.</li>
        </ul>
      </Card>
    </div>
  );
}
