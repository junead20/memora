"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, ArrowLeft, CheckCircle2, Eye, EyeOff } from "lucide-react";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Input from "@/components/ui/Input";
import ThemeToggle from "@/components/ui/ThemeToggle";
import MemoraLogo from "@/components/ui/MemoraLogo";

function ForgotPasswordContent() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token");
  const mode = params.get("mode") === "team" ? "team" : "workspace";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [developmentResetUrl, setDevelopmentResetUrl] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setDevelopmentResetUrl("");
    setError("");
    if (token && password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const response = await fetch(token ? "/api/auth/password-reset/confirm" : "/api/auth/password-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(token ? { token, password } : { email }),
      });
      const responseText = await response.text();
      let result: { error?: string; message?: string; developmentResetUrl?: string } | null = null;
      try {
        result = responseText ? JSON.parse(responseText) : null;
      } catch {
        result = null;
      }
      if (!result) {
        throw new Error(`The server returned an invalid response (HTTP ${response.status}). Check the development server terminal for its error.`);
      }
      if (!response.ok) throw new Error(result.error || "Something went wrong. Please try again.");
      if (token) {
        router.replace(`/login?mode=${mode}&notice=password-reset`);
        return;
      }
      setMessage(result.message || "If an active account uses that email, a password reset link will be sent shortly.");
      setDevelopmentResetUrl(result.developmentResetUrl || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "var(--space-6)", position: "relative" }}>
      <div style={{ position: "absolute", top: "var(--space-4)", left: "var(--space-4)" }}>
        <Link href={`/login?mode=${mode}`} className="text-secondary" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "var(--text-sm)" }}>
          <ArrowLeft style={{ width: 15, height: 15 }} /> Back to sign in
        </Link>
      </div>
      <div style={{ position: "absolute", top: "var(--space-6)", right: "var(--space-6)", zIndex: 10 }}><ThemeToggle showLabel /></div>
      <Card variant="glass" style={{ maxWidth: 460, width: "100%", padding: "var(--space-10)", boxShadow: "var(--shadow-xl)" }}>
        <div style={{ textAlign: "center", marginBottom: "var(--space-8)" }}>
          <Link href="/" style={{ display: "inline-flex", marginBottom: "var(--space-4)" }}><MemoraLogo size={40} showText /></Link>
          <h1 className="heading-4">{token ? "Set a new password" : "Forgot your password?"}</h1>
          <p className="text-secondary" style={{ fontSize: "var(--text-sm)", marginTop: "var(--space-2)" }}>
            {token ? "Choose a new password for your account." : "Enter your account email and we’ll send a reset link if it’s registered."}
          </p>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-4">
          {error && <div className="badge badge-danger flex items-center gap-2" role="alert" style={{ padding: "var(--space-3)", width: "100%" }}><AlertCircle size={15} />{error}</div>}
          {message && <div className="badge badge-success flex items-center gap-2" role="status" style={{ padding: "var(--space-3)", width: "100%" }}><CheckCircle2 size={15} />{message}</div>}
          {developmentResetUrl && (
            <div className="badge badge-warning flex flex-col gap-2" role="status" style={{ padding: "var(--space-3)", width: "100%" }}>
              <span>Development mode: email is not configured.</span>
              <a href={developmentResetUrl} style={{ color: "var(--accent-primary)", fontWeight: 600, overflowWrap: "anywhere" }}>Open the password reset link</a>
            </div>
          )}
          {!token ? (
            <label className="flex flex-col gap-1" style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>
              Email address
              <Input type="email" autoComplete="email" placeholder="you@company.com" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </label>
          ) : <>
            <label className="flex flex-col gap-1" style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>
              New password
              <Input type={showPassword ? "text" : "password"} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} maxLength={128} required rightIcon={<button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((visible) => !visible)}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button>} />
            </label>
            <p className="text-secondary" style={{ fontSize: "var(--text-xs)", marginTop: -10 }}>8–128 characters, including a letter and a number.</p>
            <label className="flex flex-col gap-1" style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>
              Confirm new password
              <Input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={8} maxLength={128} required />
            </label>
          </>}
          <Button type="submit" className="btn-primary w-full" isLoading={loading} style={{ marginTop: "var(--space-2)" }}>
            {token ? "Reset password" : "Send reset link"}
          </Button>
        </form>
      </Card>
    </main>
  );
}

export default function ForgotPasswordPage() {
  return <Suspense fallback={<main style={{ minHeight: "100vh" }} />}><ForgotPasswordContent /></Suspense>;
}
