import React from "react";
import Link from "next/link";
import { ShieldCheck, Lock, FileSearch, Activity } from "lucide-react";
import Hero from "@/components/landing/Hero";
import Features from "@/components/landing/Features";
import HowItWorks from "@/components/landing/HowItWorks";
import Button from "@/components/ui/Button";
import ThemeToggle from "@/components/ui/ThemeToggle";
import MemoraLogo from "@/components/ui/MemoraLogo";

const GOVERNANCE_PILLARS = [
  {
    icon: Lock,
    title: "Project-team access",
    description:
      "Only approved project team members and workspace admins can retrieve a team's documents. Access checks run on every search and document request.",
  },
  {
    icon: ShieldCheck,
    title: "Automated PII guard",
    description:
      "Uploads scanned for API keys, credentials, SSNs, and card patterns before indexing. Flagged files route to admin review.",
  },
  {
    icon: FileSearch,
    title: "Human-in-the-loop approvals",
    description:
      "Administrators review queued contributions with quality scores and rejection feedback before they enter memory.",
  },
  {
    icon: Activity,
    title: "Audit trail",
    description:
      "Every upload, approval, query, member invite, and re-index operation logged for governance.",
  },
];

export default function Home() {
  return (
    <>
      {/* Navigation */}
      <header
        style={{
          position: "sticky",
          top: 0,
          left: 0,
          right: 0,
          height: "64px",
          display: "flex",
          alignItems: "center",
          zIndex: 100,
          borderBottom: "1px solid var(--border-subtle)",
          background: "var(--bg-primary)",
        }}
      >
        <div
          className="container"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            width: "100%",
          }}
        >
          <Link href="/">
            <MemoraLogo size={32} showText={true} />
          </Link>

          <div className="hide-mobile" style={{ display: "flex", alignItems: "center", gap: "32px", fontSize: "14px", color: "var(--text-secondary)", fontWeight: 500 }}>
            <a href="#features">Capabilities</a>
            <a href="#how-it-works">Architecture</a>
            <a href="#governance">Security</a>
          </div>

          <nav style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <ThemeToggle />
            <Link href="/login">
              <Button variant="ghost">Sign in</Button>
            </Link>
            <Link href="/register?mode=create-team">
              <Button variant="secondary">Join or request a team</Button>
            </Link>
            <Link href="/register?mode=workspace">
              <Button className="btn-primary">Create workspace</Button>
            </Link>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main style={{ minHeight: "calc(100vh - 64px)" }}>
        <Hero />
        <Features />
        <HowItWorks />

        {/* Governance section */}
        <section id="governance" style={{ padding: "96px 0", position: "relative", zIndex: 1 }}>
          <div className="container">
            <div style={{ marginBottom: "64px", maxWidth: "640px" }}>
              <div style={{ fontSize: "13px", color: "var(--text-secondary)", marginBottom: "12px", fontWeight: 500 }}>
                Security and compliance
              </div>
              <h2 style={{ fontSize: "40px", fontWeight: 500, lineHeight: "1.2", marginBottom: "16px", letterSpacing: "-0.01em" }}>
                Built for accountability
              </h2>
              <p style={{ fontSize: "16px", lineHeight: "1.6", color: "var(--text-secondary)" }}>
                Every document, chunk, and answer respects your organization&apos;s roles, departments, and audit requirements.
              </p>
            </div>

            <div
              style={{ 
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                gap: "32px",
              }}
            >
              {GOVERNANCE_PILLARS.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <div
                    key={pillar.title}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "12px",
                    }}
                  >
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: "8px",
                        background: "var(--surface-subtle)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon style={{ width: 20, height: 20, color: "var(--text-secondary)" }} />
                    </div>
                    <h3 style={{ fontSize: "17px", fontWeight: 500 }}>
                      {pillar.title}
                    </h3>
                    <p style={{ fontSize: "14px", lineHeight: "1.6", color: "var(--text-secondary)" }}>
                      {pillar.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer
        style={{
          padding: "64px 0 32px 0",
          borderTop: "1px solid var(--border-subtle)",
          color: "var(--text-muted)",
          fontSize: "13px",
          background: "var(--bg-secondary)",
        }}
      >
        <div className="container">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "48px",
              paddingBottom: "48px",
              borderBottom: "1px solid var(--border-subtle)",
              marginBottom: "24px",
            }}
          >
            <div style={{ maxWidth: "320px" }}>
              <div style={{ marginBottom: "16px" }}>
                <MemoraLogo size={28} showText={true} />
              </div>
              <p style={{ fontSize: "13px", lineHeight: "1.6", color: "var(--text-secondary)" }}>
                Citation-backed organizational memory for engineering and operations teams.
              </p>
            </div>

            <div style={{ display: "flex", gap: "64px", flexWrap: "wrap" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "12px", fontSize: "13px" }}>
                <div style={{ color: "var(--text-primary)", marginBottom: "4px", fontWeight: 500 }}>Platform</div>
                <a href="#features" style={{ color: "var(--text-secondary)" }}>Capabilities</a>
                <a href="#how-it-works" style={{ color: "var(--text-secondary)" }}>Architecture</a>
                <a href="#governance" style={{ color: "var(--text-secondary)" }}>Security</a>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "12px", fontSize: "13px" }}>
                <div style={{ color: "var(--text-primary)", marginBottom: "4px", fontWeight: 500 }}>Workspace</div>
                <Link href="/login" style={{ color: "var(--text-secondary)" }}>Sign in</Link>
                <Link href="/register" style={{ color: "var(--text-secondary)" }}>Create organization</Link>
                <Link href="/chat" style={{ color: "var(--text-secondary)" }}>AI assistant</Link>
              </div>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "16px", fontSize: "12px" }}>
            <span>&copy; {new Date().getFullYear()} Memora</span>
            <span style={{ fontFamily: "var(--font-mono)" }}>PostgreSQL · pgvector · Next.js</span>
          </div>
        </div>
      </footer>
    </>
  );
}
