import React from "react";
import Link from "next/link";
import { Search, FileText, ChevronRight } from "lucide-react";
import Button from "../ui/Button";

export const Hero = () => {
  return (
    <section
      style={{
        position: "relative",
        padding: "80px 0 96px 0",
        minHeight: "calc(100vh - 64px)",
        display: "flex",
        alignItems: "center",
      }}
    >
      <div className="container" style={{ position: "relative", zIndex: 1 }}>
        <div style={{ maxWidth: "680px" }}>
          {/* Eyebrow */}
          <div style={{ marginBottom: "16px" }}>
            <span
              style={{
                fontSize: "13px",
                color: "var(--text-secondary)",
                fontWeight: 500,
              }}
            >
              Organizational memory system
            </span>
          </div>

          {/* Headline */}
          <h1 style={{ 
            fontSize: "56px", 
            fontWeight: 500, 
            lineHeight: "1.1",
            marginBottom: "24px",
            letterSpacing: "-0.02em",
          }}>
            Preserve institutional knowledge when employees leave
          </h1>

          {/* Subheadline */}
          <p
            style={{
              fontSize: "18px",
              lineHeight: "1.6",
              color: "var(--text-secondary)",
              marginBottom: "32px",
              maxWidth: "560px",
            }}
          >
            Turn SOPs, runbooks, and handover notes into a searchable knowledge base with exact source citations and role-based access.
          </p>

          {/* CTAs */}
          <div
            style={{ 
              display: "flex",
              gap: "12px",
              marginBottom: "48px",
              flexWrap: "wrap",
            }}
          >
            <Link href="/register">
              <Button size="lg" className="btn-primary">
                Create workspace
              </Button>
            </Link>
            <Link href="/login">
              <Button size="lg" variant="secondary">
                Sign in
              </Button>
            </Link>
          </div>

          {/* Trust signals */}
          <div
            style={{ 
              fontSize: "13px",
              color: "var(--text-muted)",
              display: "flex",
              gap: "24px",
              flexWrap: "wrap",
            }}
          >
            <span>Role-based access</span>
            <span>Vector + keyword search</span>
            <span>Source citations</span>
          </div>
        </div>

        {/* Product preview */}
        <div
          style={{
            marginTop: "64px",
            borderRadius: "12px",
            border: "1px solid var(--border-subtle)",
            background: "var(--bg-elevated)",
            overflow: "hidden",
          }}
        >
          {/* Window chrome */}
          <div
            style={{
              borderBottom: "1px solid var(--border-subtle)",
              padding: "12px 16px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              background: "var(--bg-secondary)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <div style={{ display: "flex", gap: "6px" }}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--border-subtle)" }} />
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--border-subtle)" }} />
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--border-subtle)" }} />
              </div>
              <span style={{ fontSize: "12px", color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>
                memora.internal
              </span>
            </div>
          </div>

          {/* Query and answer */}
          <div style={{ padding: "32px 24px" }}>
            {/* Question */}
            <div style={{ marginBottom: "24px", display: "flex", gap: "12px" }}>
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: "8px",
                  background: "var(--surface-subtle)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Search style={{ width: 16, height: 16, color: "var(--text-secondary)" }} />
              </div>
              <div>
                <div style={{ fontSize: "11px", color: "var(--text-muted)", marginBottom: "4px", fontFamily: "var(--font-mono)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Query
                </div>
                <div style={{ fontSize: "15px", fontWeight: 500 }}>
                  Who do I escalate to when the primary on-call is unavailable?
                </div>
              </div>
            </div>

            {/* Answer */}
            <div
              style={{
                padding: "20px",
                borderRadius: "8px",
                background: "var(--surface-sunken)",
                borderLeft: "2px solid var(--accent-primary)",
              }}
            >
              <div style={{ fontSize: "14px", lineHeight: "1.6", color: "var(--text-primary)", marginBottom: "16px" }}>
                <p style={{ marginBottom: "12px" }}>
                  Follow the Operations On-Call Escalation Chain:
                </p>
                <ol style={{ paddingLeft: "20px", display: "flex", flexDirection: "column", gap: "6px", listStyle: "decimal", fontFamily: "var(--font-mono)", fontSize: "13px" }}>
                  <li>Primary On-Call Engineer</li>
                  <li>Lead SRE: Marcus Vance (marcus.v@memora.internal) <sup style={{ color: "var(--accent-primary)", fontWeight: 600 }}>[1]</sup></li>
                  <li>CTO</li>
                </ol>
              </div>

              {/* Citation */}
              <div
                style={{
                  paddingTop: "12px",
                  borderTop: "1px solid var(--border-subtle)",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <FileText style={{ width: 13, height: 13, color: "var(--text-muted)" }} />
                <span style={{ fontSize: "12px", color: "var(--text-secondary)", fontFamily: "var(--font-mono)" }}>
                  <sup style={{ color: "var(--accent-primary)", fontWeight: 600 }}>[1]</sup> Operations Incident Management · Section 2.1
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Hero;
