"use client";

// Workspace creation, team join requests, and team invitation acceptance.
import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { UserPlus, Building2, ShieldCheck, AlertCircle, Eye, EyeOff, ArrowLeft } from "lucide-react";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Input from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import ThemeToggle from "@/components/ui/ThemeToggle";
import MemoraLogo from "@/components/ui/MemoraLogo";

interface InviteInfo {
  valid: boolean;
  expired?: boolean;
  email?: string;
  role?: string;
  department?: string;
  orgName?: string;
  teamName?: string;
  projectName?: string;
}

interface AvailableTeam { id: string; name: string; projectName: string; department: string; }

function RegisterPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const inviteToken = searchParams.get("invite");
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  // Derived: an invitation is "being checked" while a token exists and no result is in yet.
  const loadingInvite = Boolean(inviteToken) && invite === null;
  const requestedMode = searchParams.get("mode");
  const registrationMode: "workspace" | "team" | "create-team" =
    requestedMode === "team" || requestedMode === "create-team" ? requestedMode : "workspace";

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [orgName, setOrgName] = useState("");
  const [availableTeams, setAvailableTeams] = useState<AvailableTeam[]>([]);
  const [workspaceFound, setWorkspaceFound] = useState(false);
  const [projectNameInput, setProjectNameInput] = useState("");
  const [selectedTeamId, setSelectedTeamId] = useState("");
  const [department, setDepartment] = useState("GENERAL");
  const [teamLookupMessage, setTeamLookupMessage] = useState("");
  const [isLoadingTeams, setIsLoadingTeams] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (registrationMode === "workspace" || inviteToken) return;
    const domain = email.trim().toLowerCase().split("@")[1];
    let cancelled = false;

    if (!domain || !domain.includes(".")) {
      queueMicrotask(() => {
        if (cancelled) return;
        setAvailableTeams([]);
        setWorkspaceFound(false);
        setSelectedTeamId("");
        setProjectNameInput("");
        setTeamLookupMessage("");
        setIsLoadingTeams(false);
      });
      return () => {
        cancelled = true;
      };
    }

    queueMicrotask(() => {
      if (!cancelled) setIsLoadingTeams(true);
    });
    fetch(`/api/workspaces/teams?domain=${encodeURIComponent(domain)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Workspace lookup failed");
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        setAvailableTeams(data.teams ?? []);
        setWorkspaceFound(Boolean(data.organization));
        setSelectedTeamId("");
        setProjectNameInput("");
        setTeamLookupMessage(data.teams?.length ? "Workspace found. Choose a team to join." : "No approved teams are available yet. Enter a project to request a new team.");
        setIsLoadingTeams(false);
      })
      .catch((err) => {
        if (!cancelled) {
          setAvailableTeams([]);
          setWorkspaceFound(false);
          setSelectedTeamId("");
          setProjectNameInput("");
          setTeamLookupMessage(err instanceof Error ? err.message : "No workspace found for this email domain.");
          setIsLoadingTeams(false);
        }
      });
    return () => { cancelled = true; };
  }, [email, inviteToken, registrationMode]);

  // Look up invitation details. All state updates happen in async callbacks; the
  // loading flag is derived (invite === null while a token is present).
  useEffect(() => {
    if (!inviteToken) return;
    let cancelled = false;
    fetch(`/api/invites?token=${encodeURIComponent(inviteToken)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Invalid invitation"))))
      .then((data: InviteInfo) => {
        if (cancelled) return;
        setInvite(data);
        if (data.email) setEmail(data.email);
      })
      .catch(() => {
        if (!cancelled) setInvite({ valid: false });
      });
    return () => {
      cancelled = true;
    };
  }, [inviteToken]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setIsLoading(true);

    try {
      if (inviteToken) {
        // Accept invitation → then sign in
        const res = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "invite", token: inviteToken, name, password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Could not accept the invitation");

        const login = await signIn("credentials", { redirect: false, email, password });
        if (login?.error) {
          router.push("/login");
        } else {
          router.push("/team");
          router.refresh();
        }
        return;
      }

      // Create a workspace or request access to a selected team.
      const joinApprovedTeam = registrationMode === "team" && Boolean(selectedTeamId);
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(registrationMode !== "workspace"
          ? { mode: "team", name, email, password, projectName: projectNameInput, ...(joinApprovedTeam ? { teamId: selectedTeamId } : {}), department }
          : { mode: "workspace", name, email, password, orgName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Registration failed");

      if (registrationMode !== "workspace") {
        router.push(`/login?mode=team&notice=${joinApprovedTeam ? "join-request" : "team-request"}`);
        router.refresh();
        return;
      }

      const login = await signIn("credentials", { redirect: false, email, password });
      if (login?.error) {
        router.push("/login");
      } else {
        router.push("/team");
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setIsLoading(false);
    }
  };

  const passwordHint = "At least 8 characters, with a letter and a number.";
  const normalizedProjectName = projectNameInput.trim().toLocaleLowerCase();
  const matchingProjects = availableTeams.filter((team) => team.name.trim().toLocaleLowerCase() === normalizedProjectName);
  const projectSuggestions = [...new Set(availableTeams.map((team) => team.name.trim()))];

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "var(--space-6)",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div style={{ position: "absolute", top: "var(--space-6)", left: "var(--space-6)", zIndex: 10 }}>
        <Link href={registrationMode === "create-team" ? "/login?mode=team&next=team" : inviteToken || registrationMode !== "workspace" ? "/login?mode=team" : "/login?mode=workspace"} className="text-secondary" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "var(--text-sm)" }}>
          <ArrowLeft style={{ width: 15, height: 15 }} /> Back to sign in
        </Link>
      </div>
      <div style={{ position: "absolute", top: "var(--space-6)", right: "var(--space-6)", zIndex: 10 }}>
        <ThemeToggle showLabel />
      </div>

      {/* Background orbs */}
      <div
        className="animate-float"
        style={{
          position: "absolute", top: "-10%", left: "-10%", width: "500px", height: "500px", borderRadius: "50%",
          background: "radial-gradient(circle, hsla(265, 90%, 65%, 0.1) 0%, transparent 70%)",
          filter: "blur(60px)", pointerEvents: "none",
        }}
      />
      <div
        className="animate-float"
        style={{
          position: "absolute", bottom: "-10%", right: "-10%", width: "500px", height: "500px", borderRadius: "50%",
          background: "radial-gradient(circle, hsla(200, 95%, 60%, 0.08) 0%, transparent 70%)",
          filter: "blur(60px)", pointerEvents: "none", animationDelay: "-3s",
        }}
      />

      <Card
        variant="glass"
        style={{ maxWidth: "460px", width: "100%", padding: "var(--space-10)", zIndex: 1, boxShadow: "var(--shadow-xl)" }}
      >
        <div style={{ textAlign: "center", marginBottom: "var(--space-6)" }}>
          <Link href="/" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: "var(--space-3)" }}>
            <MemoraLogo size={40} showText={true} />
          </Link>
          {inviteToken ? (
            <>
              <h2 className="heading-4" style={{ fontSize: "var(--text-lg)" }}>
                {loadingInvite ? "Checking invitation…" : invite?.valid ? "Join your team" : "Invitation unavailable"}
              </h2>
              {invite?.valid && (
                <p className="text-secondary" style={{ fontSize: "var(--text-sm)", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", flexWrap: "wrap" }}>
                  <ShieldCheck style={{ width: 14, height: 14, color: "var(--accent-success)" }} />
                  {invite.orgName} · {invite.projectName || invite.teamName} · {invite.role} · {invite.department}
                </p>
              )}
              {invite && !invite.valid && (
                <p className="text-secondary" style={{ fontSize: "var(--text-sm)" }}>
                  {invite.expired
                    ? "This invitation has expired. Ask a workspace admin for a new link."
                    : "This invitation link is invalid."}
                </p>
              )}
            </>
          ) : (
            <>
              <h2 className="heading-4" style={{ fontSize: "var(--text-lg)" }}>{registrationMode === "workspace" ? "Create a workspace" : registrationMode === "create-team" || availableTeams.length === 0 ? "Create a team" : "Join a team"}</h2>
              <p className="text-secondary" style={{ fontSize: "var(--text-sm)", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
                <Building2 style={{ width: 13, height: 13 }} />
                {registrationMode === "workspace" ? "Create an organization workspace. You will be its only workspace admin." : registrationMode === "team" && availableTeams.length > 0 ? "Choose a team and department. The team lead who created it will review your request." : "Create a team for your organization. The workspace admin must approve it."}
              </p>
            </>
          )}
        </div>

        {inviteToken && invite && !invite.valid ? (
          <div style={{ textAlign: "center" }}>
            <Link href="/login">
              <Button className="btn-primary">Go to sign in</Button>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {error && (
              <div className="badge badge-danger flex items-center justify-center gap-2" style={{ padding: "var(--space-3)", borderRadius: "var(--radius-md)", width: "100%", fontSize: "var(--text-xs)" }} role="alert">
                <AlertCircle style={{ width: 14, height: 14, flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            )}
            {success && (
              <div className="badge badge-success flex items-center justify-center gap-2" style={{ padding: "var(--space-3)", borderRadius: "var(--radius-md)", width: "100%", fontSize: "var(--text-xs)" }} role="status">
                <ShieldCheck style={{ width: 14, height: 14, flexShrink: 0 }} />
                <span>{success}</span>
              </div>
            )}

            <div className="flex flex-col gap-1">
              <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>Full name</label>
              <Input type="text" placeholder="Jane Smith" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
            </div>

            <div className="flex flex-col gap-1">
              <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>
                Email address {invite?.email ? "(from your invitation)" : ""}
              </label>
              <Input
                type="email"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                readOnly={Boolean(invite?.email)}
                style={invite?.email ? { opacity: 0.8 } : undefined}
              />
            </div>

            {!inviteToken && registrationMode === "workspace" && <div className="flex flex-col gap-1">
              <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>Organization / company name</label>
              <Input
                type="text"
                placeholder="Organization name"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                required
                maxLength={80}
              />
            </div>}

            {!inviteToken && registrationMode !== "workspace" && teamLookupMessage && (
              <p className="text-secondary" style={{ fontSize: "var(--text-xs)" }}>
                {teamLookupMessage}{teamLookupMessage.includes("No workspace is registered") && <> — <a href="/register?mode=workspace" style={{ color: "var(--accent-primary)" }}>create a workspace</a> first.</>}
              </p>
            )}

            {!inviteToken && registrationMode !== "workspace" && (registrationMode === "create-team" || availableTeams.length === 0) && (
              <>
                <div className="flex flex-col gap-1">
                  <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>Team name</label>
                  <Input value={projectNameInput} onChange={(e) => setProjectNameInput(e.target.value)} placeholder="Team name" required maxLength={100} />
                </div>
                <div className="flex flex-col gap-1">
                  <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>Department</label>
                  <Select value={department} onChange={(e) => setDepartment(e.target.value)} options={Object.entries({ GENERAL: "General", ENGINEERING: "Engineering", HR: "Human Resources", FINANCE: "Finance", OPERATIONS: "Operations", SALES: "Sales", LEGAL: "Legal" }).map(([value, label]) => ({ value, label }))} />
                </div>
              </>
            )}

            {!inviteToken && registrationMode === "team" && availableTeams.length > 0 && (
              <>
                <div className="flex flex-col gap-1">
                  <label htmlFor="team-project-name" style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>Team name</label>
                  <Input
                    id="team-project-name"
                    type="text"
                    list="approved-teams"
                    placeholder="Type or select a team"
                    value={projectNameInput}
                    onChange={(e) => {
                      const value = e.target.value;
                      setProjectNameInput(value);
                      const matches = availableTeams.filter((team) => team.name.trim().toLocaleLowerCase() === value.trim().toLocaleLowerCase());
                      setSelectedTeamId(matches.length === 1 ? matches[0].id : "");
                      if (matches.length === 1) setDepartment(matches[0].department);
                    }}
                    required
                    autoComplete="off"
                    disabled={isLoadingTeams || availableTeams.length === 0}
                  />
                  <datalist id="approved-teams">
                    {projectSuggestions.map((project) => <option key={project} value={project} />)}
                  </datalist>
                  {normalizedProjectName && matchingProjects.length === 0 && availableTeams.length > 0 && (
                    <span style={{ fontSize: "10px", color: "var(--accent-danger)" }}>No approved team matches that name. Ask the workspace admin to approve the team first.</span>
                  )}
                  {matchingProjects.length > 1 && (
                    <Select
                      aria-label="Team within project"
                      value={selectedTeamId}
                      onChange={(e) => {
                        setSelectedTeamId(e.target.value);
                        const selected = matchingProjects.find((team) => team.id === e.target.value);
                        if (selected) setDepartment(selected.department);
                      }}
                      options={[{ value: "", label: "Select your team" }, ...matchingProjects.map((team) => ({ value: team.id, label: `${team.name} · ${team.department}` }))]}
                      required
                    />
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>Department</label>
                  <Select value={department} onChange={(e) => setDepartment(e.target.value)} options={Object.entries({ GENERAL: "General", ENGINEERING: "Engineering", HR: "Human Resources", FINANCE: "Finance", OPERATIONS: "Operations", SALES: "Sales", LEGAL: "Legal" }).map(([value, label]) => ({ value, label }))} />
                </div>
              </>
            )}

            <div className="flex flex-col gap-1">
              <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>Password</label>
              <Input
                type={showPassword ? "text" : "password"}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
                rightIcon={
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    style={{ color: "var(--text-muted)", display: "flex", padding: 0 }}
                  >
                    {showPassword ? <EyeOff style={{ width: 15, height: 15 }} /> : <Eye style={{ width: 15, height: 15 }} />}
                  </button>
                }
              />
              <span style={{ fontSize: "10px", color: "var(--text-muted)" }}>{passwordHint}</span>
            </div>

            <Button type="submit" className="btn-primary w-full" isLoading={isLoading} disabled={Boolean(success) || isLoadingTeams || (registrationMode !== "workspace" && !workspaceFound)} style={{ marginTop: "var(--space-2)", justifyContent: "center" }}>
              <UserPlus style={{ width: 16, height: 16, marginRight: 8 }} />
              {inviteToken ? "Join team" : registrationMode === "workspace" ? "Create workspace" : registrationMode === "create-team" || availableTeams.length === 0 ? "Create team" : "Request to join team"}
            </Button>
          </form>
        )}

        {!inviteToken && (
          <div style={{ marginTop: "var(--space-6)", textAlign: "center", fontSize: "var(--text-sm)" }}>
            {registrationMode !== "workspace" && <div style={{ marginBottom: "var(--space-3)" }}>
              {registrationMode === "create-team"
                ? <a href="/register?mode=team" style={{ color: "var(--accent-primary)", fontWeight: 600 }}>Joining an existing team?</a>
                : <a href="/register?mode=create-team" style={{ color: "var(--accent-primary)", fontWeight: 600 }}>Request a new team instead</a>}
            </div>}
            <span className="text-secondary">Already have an account? </span>
            <Link href={registrationMode === "workspace" ? "/login?mode=workspace" : registrationMode === "create-team" ? "/login?mode=team&next=team" : "/login?mode=team"} style={{ color: "var(--accent-primary)", fontWeight: 600 }}>
              Sign in
            </Link>
          </div>
        )}
      </Card>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
      <RegisterPageContent />
    </Suspense>
  );
}
