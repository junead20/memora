import React from "react";

interface Step {
  number: string;
  title: string;
  subtitle: string;
  description: string;
}

const steps: Step[] = [
  {
    number: "01",
    title: "Capture and validate",
    subtitle: "PDF, DOCX, Markdown, email, notes",
    description:
      "Upload operational documents. Text is extracted, quality scored, and scanned for PII or secrets before indexing.",
  },
  {
    number: "02",
    title: "Chunk, embed, index",
    subtitle: "Section-aware chunking, pgvector",
    description:
      "Documents split along heading and page boundaries with configurable overlap, converted to 1536-dimensional vectors, and indexed with full-text search.",
  },
  {
    number: "03",
    title: "Retrieve with RBAC",
    subtitle: "Hybrid search, grounded answers",
    description:
      "Natural language questions enforce role and department visibility in SQL, fuse vector and keyword hits, and return citation-backed answers.",
  },
];

export const HowItWorks = () => {
  return (
    <section
      id="how-it-works"
      style={{
        padding: "96px 0",
        position: "relative",
        zIndex: 1,
        borderTop: "1px solid var(--border-subtle)",
        background: "var(--bg-secondary)",
      }}
    >
      <div className="container">
        <div style={{ marginBottom: "64px", maxWidth: "640px" }}>
          <div style={{ fontSize: "13px", color: "var(--text-secondary)", marginBottom: "12px", fontWeight: 500 }}>
            Architecture
          </div>
          <h2 style={{ fontSize: "40px", fontWeight: 500, lineHeight: "1.2", marginBottom: "16px", letterSpacing: "-0.01em" }}>
            How Memora preserves context
          </h2>
          <p style={{ fontSize: "16px", lineHeight: "1.6", color: "var(--text-secondary)" }}>
            A retrieval-augmented generation pipeline built on PostgreSQL, Prisma, and Next.js.
          </p>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "row",
            gap: "32px",
            flexWrap: "wrap",
          }}
        >
          {steps.map((step) => (
            <div
              key={step.number}
              style={{
                flex: "1 1 280px",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
                position: "relative",
              }}
            >
              <div
                style={{
                  fontSize: "13px",
                  fontFamily: "var(--font-mono)",
                  color: "var(--text-muted)",
                  marginBottom: "4px",
                }}
              >
                {step.subtitle}
              </div>

              <h3
                style={{
                  fontSize: "20px",
                  fontWeight: 500,
                  marginBottom: "4px",
                }}
              >
                {step.title}
              </h3>

              <p
                style={{
                  fontSize: "14px",
                  lineHeight: "1.6",
                  color: "var(--text-secondary)",
                }}
              >
                {step.description}
              </p>

              <div
                style={{
                  position: "absolute",
                  top: 0,
                  right: 0,
                  fontSize: "72px",
                  fontWeight: 600,
                  color: "var(--border-subtle)",
                  lineHeight: 1,
                  fontFamily: "var(--font-mono)",
                  opacity: 0.15,
                }}
              >
                {step.number}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default HowItWorks;
