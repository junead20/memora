"use client";

// Team directory, admin invitations (copyable sign-up links) and the AI Expert Finder.
import React, { useEffect, useState } from "react";
import Link from "next/link";
import Card from "@/components/ui/Card";
import Input from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import EmptyState from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/Confirm";
import { useSession } from "next-auth/react";
import { useApi } from "@/hooks/useApi";
import { Users, UserPlus, Search, Trophy, Mail, Copy, Trash2, Link2, ArrowLeft } from "lucide-react";
import { DEPARTMENT_LABELS, ROLE_LABELS, relativeTime } from "@/lib/utils";

interface TeamMember {
  id: string;
  name: string | null;
  email: string;
  role: string;
  department: string;
  status: "active" | "pending" | "expired" | "deactivated";
  inviteExpiresAt: string | null;
  createdAt: string;
  documentCount: number;
}

interface Expert {
  userId: string;
  userName: string;
  userEmail: string;
  role: string;
  department: string;
  relevance: number;
  documents: { id: string; title: string }[];
}

interface WorkspaceTeam {
  id: string; name: string; projectName: string; department: string; status: string;
  manager: { id: string; name: string | null; email: string } | null;
  pendingJoinRequests: number; memberCount: number; documentCount: number;
}
interface JoinRequest { id: string; teamId: string; teamName: string; projectName: string; user: { id: string; name: string | null; email: string; department: string; }; }

const DEPARTMENT_OPTIONS = Object.entries(DEPARTMENT_LABELS).map(([value, label]) => ({ value, label }));
const ROLE_OPTIONS = Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }));

export default function TeamPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const { data: session } = useSession();
  const isAdmin = (session?.user as { role?: string } | undefined)?.role === "ADMIN";
  const role = (session?.user as { role?: string } | undefined)?.role;
  const canRequestTeam = role !== "ADMIN" && role !== "VIEWER";

  const { data: teamData, loading, reload: reloadMembers } = useApi<{ members: TeamMember[] }>("/api/team");
  const members = teamData?.members ?? [];
  const { data: workspaceTeamsData, reload: reloadTeams } = useApi<{ teams: WorkspaceTeam[]; canApproveTeamRequests: boolean }>("/api/teams");
  const workspaceTeams = workspaceTeamsData?.teams ?? [];
  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>([]);
  const [teamName, setTeamName] = useState("");
  const [projectName, setProjectName] = useState("");
  const [teamDepartment, setTeamDepartment] = useState("GENERAL");
  const [creatingTeam, setCreatingTeam] = useState(false);

  // Invite form
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState("MEMBER");
  const [inviteDepartment, setInviteDepartment] = useState("GENERAL");
  const [inviteTeamId, setInviteTeamId] = useState("");
  const [inviting, setInviting] = useState(false);
  const [inviteLink, setInviteLink] = useState<{ url: string; expiresAt: string } | null>(null);

  // Expert finder
  const [expertQuery, setExpertQuery] = useState("");
  const [experts, setExperts] = useState<Expert[]>([]);
  const [searchingExpert, setSearchingExpert] = useState(false);

  const managedTeams = workspaceTeams.filter((team) => team.manager?.id === session?.user?.id && team.status === "APPROVED");
  useEffect(() => {
    let cancelled = false;
    Promise.all(managedTeams.map(async (team) => {
      const res = await fetch(`/api/teams/${team.id}/requests`);
      if (!res.ok) return [];
      const data = await res.json();
      return (data.requests ?? []).map((request: Omit<JoinRequest, "teamId" | "teamName" | "projectName">) => ({
        ...request, teamId: team.id, teamName: team.name, projectName: team.projectName,
      }));
    })).then((groups) => { if (!cancelled) setJoinRequests(groups.flat()); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [workspaceTeamsData, session?.user?.id]);

  const createTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingTeam(true);
    try {
      const res = await fetch("/api/teams", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: teamName, projectName, department: teamDepartment }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Team request failed");
      toast.success(data.message);
      setTeamName(""); setProjectName("");
      reloadTeams();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Team request failed");
    } finally { setCreatingTeam(false); }
  };

  const reviewTeam = async (teamId: string, action: "approve" | "reject") => {
    const res = await fetch("/api/teams", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ teamId, action }) });
    const data = await res.json();
    if (!res.ok) { toast.error(data.error ?? "Could not review team request"); return; }
    toast.success(data.message); reloadTeams();
  };

  const reviewJoin = async (request: JoinRequest, action: "approve" | "reject") => {
    const res = await fetch(`/api/teams/${request.teamId}/requests`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId: request.id, action }) });
    const data = await res.json();
    if (!res.ok) { toast.error(data.error ?? "Could not review join request"); return; }
    toast.success(data.message); reloadMembers(); reloadTeams();
    setJoinRequests((items) => items.filter((item) => item.id !== request.id));
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviting(true);
    try {
      const res = await fetch("/api/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail, name: inviteName, role: inviteRole, department: inviteDepartment, teamId: inviteTeamId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Invitation failed");
      setInviteLink({ url: `${window.location.origin}${data.inviteUrl}`, expiresAt: data.expiresAt });
      toast.success(data.message);
      setInviteEmail("");
      setInviteName("");
      reloadMembers();
      reloadTeams();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Invitation failed");
    } finally {
      setInviting(false);
    }
  };

  const handleMemberChange = async (member: TeamMember, patch: { role?: string; department?: string }) => {
    try {
      const res = await fetch("/api/team", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: member.id, ...patch }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Update failed");
      toast.success(`${member.name || member.email} updated`);
      reloadMembers();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Update failed");
    }
  };

  const handleRemove = async (member: TeamMember) => {
    const ok = await confirm({
      title: "Permanently delete employee?",
      message: `${member.name || member.email}'s account, team memberships, requests, conversations, and activity will be deleted. Their uploaded documents stay in organizational memory and will show as uploaded by a former member.`,
      confirmLabel: "Delete permanently",
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/team?id=${member.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Removal failed");
      toast.success(data.message);
      reloadMembers();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Removal failed");
    }
  };

  const handleExpertSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expertQuery.trim()) return;
    setSearchingExpert(true);
    setExperts([]);
    try {
      const res = await fetch(`/api/team/expert?query=${encodeURIComponent(expertQuery)}`);
      const data = await res.json();
      if (res.ok) setExperts(data.experts ?? []);
    } catch {
      toast.error("Expert search failed.");
    } finally {
      setSearchingExpert(false);
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <div className="flex justify-between items-start gap-4" style={{ flexWrap: "wrap" }}>
        <div>
          <h1 className="heading-3" style={{ marginBottom: "var(--space-2)" }}>Teams, projects &amp; experts</h1>
          <p className="text-secondary">
            {isAdmin ? "Review employee team requests. Approved teams get a private document space and a team lead." : "Request a team and project, then invite teammates or approve their join requests after approval."}
          </p>
        </div>
        <Link href="/chat" className="text-secondary" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "var(--text-sm)" }}>
          <ArrowLeft style={{ width: 15, height: 15 }} /> Back to assistant
        </Link>
      </div>

      {(isAdmin || canRequestTeam) && (
        <Card variant="glass" style={{ padding: "var(--space-6)" }}>
          {canRequestTeam && <>
          <h3 className="heading-4" style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-2)" }}>Request a new team</h3>
          <p className="text-secondary" style={{ fontSize: "var(--text-sm)", marginBottom: "var(--space-4)" }}>
            Submit a team, project, and department for workspace admin approval. You become its team lead after approval.
          </p>
          <form onSubmit={createTeam} className="flex items-end gap-3" style={{ flexWrap: "wrap", marginBottom: "var(--space-5)" }}>
            <div className="flex flex-col gap-1" style={{ flex: "1 1 150px" }}>
              <label style={{ fontSize: "var(--text-xs)" }}>Team name</label>
              <Input value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="Platform team" required maxLength={60} />
            </div>
            <div className="flex flex-col gap-1" style={{ flex: "1 1 170px" }}>
              <label style={{ fontSize: "var(--text-xs)" }}>Project name</label>
              <Input value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="Project Atlas" required maxLength={100} />
            </div>
            <div className="flex flex-col gap-1" style={{ flex: "1 1 160px" }}>
              <label style={{ fontSize: "var(--text-xs)" }}>Department</label>
              <Select value={teamDepartment} onChange={(e) => setTeamDepartment(e.target.value)} options={DEPARTMENT_OPTIONS} />
            </div>
            <Button type="submit" className="btn-primary" isLoading={creatingTeam}>Send team request</Button>
          </form>
          </>}

          {workspaceTeamsData?.canApproveTeamRequests && workspaceTeams.some((team) => team.status === "PENDING") && (
            <div style={{ marginBottom: "var(--space-5)" }}>
              <strong>Team requests awaiting workspace approval</strong>
              {workspaceTeams.filter((team) => team.status === "PENDING").map((team) => (
                <div key={team.id} className="flex justify-between items-center gap-3" style={{ padding: "var(--space-3) 0", borderBottom: "1px solid var(--border-subtle)", flexWrap: "wrap" }}>
                  <span>{team.name} · {team.projectName} · {DEPARTMENT_LABELS[team.department] ?? team.department} · {team.manager?.name || team.manager?.email}</span>
                  <div className="flex gap-2">
                    <Button className="btn-sm btn-primary" onClick={() => reviewTeam(team.id, "approve")}>Approve</Button>
                    <Button className="btn-sm" variant="ghost" onClick={() => reviewTeam(team.id, "reject")}>Reject</Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {joinRequests.length > 0 && (
            <div style={{ marginBottom: "var(--space-5)" }}>
              <strong>Team member requests</strong>
              {joinRequests.map((request) => (
                <div key={request.id} className="flex justify-between items-center gap-3" style={{ padding: "var(--space-3) 0", borderBottom: "1px solid var(--border-subtle)", flexWrap: "wrap" }}>
                  <span>{request.user.name || request.user.email} · {request.teamName} / {request.projectName} · {DEPARTMENT_LABELS[request.user.department] ?? request.user.department}</span>
                  <div className="flex gap-2">
                    <Button className="btn-sm btn-primary" onClick={() => reviewJoin(request, "approve")}>Accept</Button>
                    <Button className="btn-sm" variant="ghost" onClick={() => reviewJoin(request, "reject")}>Reject</Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2" style={{ flexWrap: "wrap" }}>
            {workspaceTeams.map((team) => <Badge key={team.id} variant={team.status === "APPROVED" ? "primary" : "warning"}>{team.projectName || team.name} · {team.name} · {team.status.toLowerCase()}</Badge>)}
          </div>
        </Card>
      )}

      <div className="flex" style={{ flexDirection: "row", gap: "var(--space-6)", flexWrap: "wrap" }}>
        <div style={{ flex: "2 2 460px", display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
          {/* Directory */}
          <Card variant="glass" style={{ padding: "var(--space-6)" }}>
            <h3
              className="heading-4"
              style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-4)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}
            >
              <Users style={{ width: 18, height: 18, color: "var(--accent-secondary)" }} />
              Members ({members.length})
            </h3>

            {loading ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
                <div className="skeleton" style={{ height: "52px" }} />
                <div className="skeleton" style={{ height: "52px" }} />
              </div>
            ) : members.length === 0 ? (
              <EmptyState icon={<Users style={{ width: 32, height: 32 }} />} title="No members yet" />
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
                {members.map((member) => (
                  <div
                    key={member.id}
                    className="glass"
                    style={{
                      padding: "var(--space-3) var(--space-4)",
                      borderRadius: "var(--radius-md)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "var(--space-3)",
                      border: "1px solid var(--border-subtle)",
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ minWidth: "180px", flex: 1 }}>
                      <div style={{ fontSize: "var(--text-sm)", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
                        {member.name || member.email}
                        {member.status === "pending" && <Badge variant="warning">invite pending</Badge>}
                        {member.status === "expired" && <Badge variant="danger">invite expired</Badge>}
                        {member.status === "deactivated" && <Badge variant="secondary">deactivated</Badge>}
                      </div>
                      <div style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)", display: "flex", alignItems: "center", gap: "4px" }}>
                        <Mail style={{ width: 11, height: 11 }} /> {member.email} · {member.documentCount} docs · joined {relativeTime(member.createdAt)}
                      </div>
                    </div>

                    {isAdmin ? (
                      <div className="flex items-center gap-2" style={{ flexWrap: "wrap" }}>
                        <Select
                          value={member.role}
                          onChange={(e) => handleMemberChange(member, { role: e.target.value })}
                          options={ROLE_OPTIONS}
                          style={{ height: "34px", fontSize: "var(--text-xs)", width: "110px" }}
                          aria-label={`Role for ${member.email}`}
                        />
                        <Select
                          value={member.department}
                          onChange={(e) => handleMemberChange(member, { department: e.target.value })}
                          options={DEPARTMENT_OPTIONS}
                          style={{ height: "34px", fontSize: "var(--text-xs)", width: "130px" }}
                          aria-label={`Department for ${member.email}`}
                        />
                        {member.id !== session?.user?.id && (
                          <Button
                            variant="ghost"
                            className="btn-icon"
                            onClick={() => handleRemove(member)}
                            style={{ color: "var(--accent-danger)" }}
                            aria-label={`Permanently delete ${member.email}`}
                          >
                            <Trash2 style={{ width: 14, height: 14 }} />
                          </Button>
                        )}
                      </div>
                    ) : (
                      <Badge variant={member.role === "ADMIN" ? "danger" : "primary"}>
                        {ROLE_LABELS[member.role] ?? member.role} · {DEPARTMENT_LABELS[member.department] ?? member.department}
                      </Badge>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Workspace admins and team managers invite into a specific team. */}
          {(isAdmin || managedTeams.length > 0) && (
            <Card variant="glass" style={{ padding: "var(--space-6)" }}>
              <h3
                className="heading-4"
                style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-4)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}
              >
                <UserPlus style={{ width: 18, height: 18, color: "var(--accent-primary)" }} />
                Invite a member to a team
              </h3>
              <p className="text-secondary" style={{ fontSize: "var(--text-xs)", marginBottom: "var(--space-4)" }}>
                Generates a sign-up link — share it with the person directly (no email server required).
              </p>

              <form onSubmit={handleInvite} className="flex flex-col gap-4">
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-4)" }}>
                  <div className="flex flex-col gap-1">
                    <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>Name</label>
                    <Input type="text" placeholder="Jane Smith" value={inviteName} onChange={(e) => setInviteName(e.target.value)} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>Email *</label>
                    <Input type="email" placeholder="jane@company.com" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} required />
                  </div>
                </div>
                <div className="flex justify-between items-center gap-4 flex-wrap">
                  <div style={{ flex: 1, minWidth: "150px" }}>
                    <Select value={inviteTeamId} onChange={(e) => {
                      setInviteTeamId(e.target.value);
                      const selected = workspaceTeams.find((team) => team.id === e.target.value);
                      if (selected) setInviteDepartment(selected.department);
                    }} options={[{ value: "", label: "Select team / project" }, ...workspaceTeams.filter((team) => team.status === "APPROVED" && (isAdmin || team.manager?.id === session?.user?.id)).map((team) => ({ value: team.id, label: `${team.projectName || team.name} · ${team.name}` }))]} style={{ height: "42px", width: "100%" }} aria-label="Team" required />
                  </div>
                  <div style={{ flex: 1, minWidth: "150px" }}>
                    <Select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)} options={ROLE_OPTIONS.filter((option) => option.value === "MEMBER" || option.value === "VIEWER")} style={{ height: "42px", width: "100%" }} aria-label="Role" />
                  </div>
                  <Button type="submit" className="btn-primary" isLoading={inviting} style={{ height: "42px", flex: "1", minWidth: "150px", justifyContent: "center" }}>
                    Create invite link
                  </Button>
                </div>
              </form>

              {inviteLink && (
                <div
                  className="glass animate-fade-in-up"
                  style={{ marginTop: "var(--space-4)", padding: "var(--space-4)", borderRadius: "var(--radius-md)", border: "1px solid hsla(265, 90%, 65%, 0.25)" }}
                >
                  <div className="flex items-center gap-2" style={{ marginBottom: "var(--space-2)", fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                    <Link2 style={{ width: 13, height: 13, color: "var(--accent-primary)" }} />
                    Valid until {new Date(inviteLink.expiresAt).toLocaleDateString()}
                  </div>
                  <div className="flex gap-2" style={{ alignItems: "center" }}>
                    <code
                      style={{
                        flex: 1,
                        fontSize: "10px",
                        padding: "var(--space-2) var(--space-3)",
                        background: "var(--surface-sunken)",
                        borderRadius: "var(--radius-sm)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        fontFamily: "var(--font-mono)",
                      }}
                    >
                      {inviteLink.url}
                    </code>
                    <Button
                      variant="secondary"
                      className="btn-sm"
                      onClick={async () => {
                        await navigator.clipboard.writeText(inviteLink.url);
                        toast.success("Invite link copied");
                      }}
                    >
                      <Copy style={{ width: 12, height: 12, marginRight: 4 }} /> Copy
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          )}
        </div>

        {/* Expert finder */}
        <Card variant="glass" style={{ flex: "1 1 320px", padding: "var(--space-6)" }}>
          <h3
            className="heading-4"
            style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-2)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}
          >
            <Trophy style={{ width: 18, height: 18, color: "var(--accent-warning)" }} />
            Expert finder
          </h3>
          <p className="text-secondary" style={{ fontSize: "var(--text-xs)", marginBottom: "var(--space-6)" }}>
            Describe a topic — Memora ranks the authors of the most relevant approved documents.
          </p>

          <form onSubmit={handleExpertSearch} className="flex gap-2" style={{ marginBottom: "var(--space-6)" }}>
            <div style={{ flex: 1 }}>
              <Input type="text" placeholder="e.g. refunds, db credentials…" value={expertQuery} onChange={(e) => setExpertQuery(e.target.value)} required />
            </div>
            <Button type="submit" className="btn-primary" disabled={searchingExpert}>
              Find
            </Button>
          </form>

          {searchingExpert ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
              <div className="skeleton" style={{ height: "70px" }} />
              <div className="skeleton" style={{ height: "70px" }} />
            </div>
          ) : experts.length === 0 ? (
            <div style={{ textAlign: "center", color: "var(--text-muted)", fontSize: "var(--text-xs)", padding: "var(--space-8) 0" }}>
              <Search style={{ width: 28, height: 28, margin: "0 auto var(--space-2) auto", opacity: 0.5 }} />
              Search a topic to locate its experts.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
              {experts.map((expert, idx) => (
                <div
                  key={expert.userId}
                  className="glass-card"
                  style={{
                    padding: "var(--space-4)",
                    borderRadius: "var(--radius-md)",
                    background: "var(--surface-subtle)",
                    borderLeft: `4px solid ${idx === 0 ? "var(--accent-warning)" : "var(--accent-secondary)"}`,
                  }}
                >
                  <div className="flex justify-between items-start" style={{ marginBottom: "var(--space-2)", width: "100%" }}>
                    <div>
                      <div style={{ fontSize: "var(--text-sm)", fontWeight: 600 }}>{expert.userName}</div>
                      <div style={{ fontSize: "11px", color: "var(--text-muted)", display: "flex", alignItems: "center", gap: "4px" }}>
                        <Mail style={{ width: 11, height: 11 }} />
                        {expert.userEmail}
                      </div>
                    </div>
                    <Badge variant={idx === 0 ? "warning" : "secondary"}>
                      {(expert.relevance * 100).toFixed(0)}% match
                    </Badge>
                  </div>
                  <div style={{ fontSize: "10px", color: "var(--text-secondary)" }}>
                    {expert.documents.length} matching document{expert.documents.length === 1 ? "" : "s"} ·{" "}
                    <em>{expert.documents[0]?.title}</em>
                    {expert.documents.length > 1 ? ` +${expert.documents.length - 1} more` : ""}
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
