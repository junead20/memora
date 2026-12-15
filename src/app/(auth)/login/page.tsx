"use client";

import React, { Suspense, useState } from "react";
import { getSession, signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { AlertCircle, Eye, EyeOff, Lock, ArrowLeft } from "lucide-react";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Input from "@/components/ui/Input";
import ThemeToggle from "@/components/ui/ThemeToggle";
import MemoraLogo from "@/components/ui/MemoraLogo";

function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const loginMode = searchParams.get("mode") === "team" ? "team" : "workspace";
  const returnToTeams = searchParams.get("next") === "team";
  const notice = searchParams.get("notice");
  const requestNotice = notice === "team-request"
    ? "Your team request was sent to the workspace admin. You can sign in after it is approved."
    : notice === "join-request"
      ? "Your join request was sent to the team lead. New accounts can sign in after approval; existing members can sign in as usual."
      : notice === "password-reset"
        ? "Password reset successfully. Sign in with your new password."
      : "";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      const result = await signIn("credentials", {
        redirect: false,
        email,
        password,
      });

      if (result?.error) {
        setError("Invalid email or password");
      } else {
        const session = await getSession();
        router.push(loginMode === "team" || session?.user?.role === "ADMIN" || returnToTeams ? "/team" : "/chat");
        router.refresh();
      }
    } catch (err) {
      setError("An unexpected error occurred. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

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
        <div style={{ position: "absolute", top: "var(--space-4)", left: "var(--space-4)" }}>
          <Link href="/" className="text-secondary" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "var(--text-sm)" }}>
            <ArrowLeft style={{ width: 15, height: 15 }} /> Back to home
          </Link>
        </div>
      <div style={{ position: "absolute", top: "var(--space-6)", right: "var(--space-6)", zIndex: 10 }}>
        <ThemeToggle showLabel />
      </div>

      {/* Background Orbs */}
      <div
        className="animate-float"
        style={{
          position: "absolute",
          top: "-10%",
          right: "-10%",
          width: "500px",
          height: "500px",
          borderRadius: "50%",
          background: "radial-gradient(circle, hsla(265, 90%, 65%, 0.1) 0%, transparent 70%)",
          filter: "blur(60px)",
          pointerEvents: "none",
        }}
      />
      <div
        className="animate-float"
        style={{
          position: "absolute",
          bottom: "-10%",
          left: "-10%",
          width: "500px",
          height: "500px",
          borderRadius: "50%",
          background: "radial-gradient(circle, hsla(200, 95%, 60%, 0.08) 0%, transparent 70%)",
          filter: "blur(60px)",
          pointerEvents: "none",
          animationDelay: "-3s",
        }}
      />

      <Card
        variant="glass"
        style={{
          maxWidth: "420px",
          width: "100%",
          padding: "var(--space-10)",
          zIndex: 1,
          boxShadow: "var(--shadow-xl)",
        }}
      >
        <div style={{ textAlign: "center", marginBottom: "var(--space-8)" }}>
          <Link href="/" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: "var(--space-3)" }}>
            <MemoraLogo size={40} showText={true} />
          </Link>
          <h2 className="heading-4" style={{ fontSize: "var(--text-lg)" }}>
            {loginMode === "team" ? "Team sign in" : "Workspace sign in"}
          </h2>
          <p className="text-secondary" style={{ fontSize: "var(--text-sm)" }}>
            Sign in with your {loginMode === "team" ? "team" : "workspace"} account. Access is limited to your approved team memberships.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {requestNotice && (
            <div className="badge badge-success flex items-center justify-center" style={{ padding: "var(--space-3)", borderRadius: "var(--radius-md)", width: "100%", fontSize: "var(--text-xs)" }} role="status">
              {requestNotice}
            </div>
          )}
          {error && (
            <div
              className="badge badge-danger flex items-center justify-center gap-2"
              style={{
                padding: "var(--space-3)",
                borderRadius: "var(--radius-md)",
                width: "100%",
                fontSize: "var(--text-xs)",
              }}
              role="alert"
            >
              <AlertCircle style={{ width: 14, height: 14, flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>
              Email address
            </label>
            <Input
              type="email"
              placeholder="you@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="flex flex-col gap-1">
            <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>
              Password
            </label>
            <Input
              type={showPassword ? "text" : "password"}
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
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
          </div>

          <div style={{ textAlign: "right", marginTop: "calc(var(--space-2) * -1)" }}>
            <Link href={`/forgot-password?mode=${loginMode}`} style={{ color: "var(--accent-primary)", fontSize: "var(--text-xs)", fontWeight: 600 }}>
              Forgot password?
            </Link>
          </div>

          <Button type="submit" className="btn-primary w-full" isLoading={isLoading} style={{ marginTop: "var(--space-2)" }}>
            Sign In
          </Button>
        </form>

        <div style={{ marginTop: "var(--space-6)", textAlign: "center", fontSize: "var(--text-sm)", display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
          <span className="text-secondary">New to Memora?</span>
          <Link href="/register?mode=workspace" style={{ color: "var(--accent-primary)", fontWeight: 600 }}>Create an organization workspace</Link>
          <Link href="/register?mode=team" style={{ color: "var(--accent-primary)", fontWeight: 600 }}>Sign up for a team</Link>
          <Link href="/register?mode=create-team" style={{ color: "var(--accent-primary)", fontWeight: 600 }}>Request a new team</Link>
        </div>
        <div
          style={{
            marginTop: "var(--space-5)",
            paddingTop: "var(--space-4)",
            borderTop: "1px solid var(--border-subtle)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "6px",
            fontSize: "11px",
            color: "var(--text-muted)",
          }}
        >
          <Lock style={{ width: 12, height: 12 }} />
          Encrypted sessions &middot; Approved team access
        </div>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
      <LoginPageContent />
    </Suspense>
  );
}
