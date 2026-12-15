import React from "react";
import { Database, FileCheck2, MessageSquareQuote, UserCheck, Zap, BarChart3 } from "lucide-react";

interface FeatureItem {
  icon: React.ComponentType<{ style?: React.CSSProperties }>;
  title: string;
  description: string;
}

const featuresList: FeatureItem[] = [
  {
    icon: Database,
    title: "Multi-format ingestion",
    description:
      "Upload PDFs, Word documents, Markdown, email exports, or meeting notes. Sections are extracted and indexed automatically.",
  },
  {
    icon: MessageSquareQuote,
    title: "Grounded answers",
    description:
      "Natural language questions return exact answers from your documents with GPT-4o synthesis or sentence extraction.",
  },
  {
    icon: FileCheck2,
    title: "Source citations",
    description:
      "Every answer links to its source document, section, and page number so teams can verify context in one click.",
  },
  {
    icon: UserCheck,
    title: "Expert finder",
    description:
      "Locate subject matter experts by topic even after team transitions or employee departures.",
  },
  {
    icon: Zap,
    title: "Faster onboarding",
    description:
      "New engineers and analysts get a self-serve assistant on day one instead of hunting through folders.",
  },
  {
    icon: BarChart3,
    title: "Usage analytics",
    description:
      "Track organizational questions, citation coverage, response time, and full audit logs.",
  },
];

export const Features = () => {
  return (
    <section id="features" style={{ padding: "96px 0", position: "relative", zIndex: 1 }}>
      <div className="container">
        <div style={{ marginBottom: "64px", maxWidth: "640px" }}>
          <div style={{ fontSize: "13px", color: "var(--text-secondary)", marginBottom: "12px", fontWeight: 500 }}>
            Capabilities
          </div>
          <h2 style={{ fontSize: "40px", fontWeight: 500, lineHeight: "1.2", marginBottom: "16px", letterSpacing: "-0.01em" }}>
            Built for operational continuity
          </h2>
          <p style={{ fontSize: "16px", lineHeight: "1.6", color: "var(--text-secondary)" }}>
            Stop institutional memory from walking out the door. Keep documentation, decisions, and context searchable in one workspace.
          </p>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
            gap: "32px",
          }}
        >
          {featuresList.map((feature) => {
            const Icon = feature.icon;
            return (
              <div
                key={feature.title}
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
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: "8px",
                    background: "var(--surface-subtle)",
                  }}
                >
                  <Icon style={{ width: 20, height: 20, color: "var(--text-secondary)" }} />
                </div>

                <h3 style={{ fontSize: "17px", fontWeight: 500 }}>
                  {feature.title}
                </h3>

                <p style={{ fontSize: "14px", lineHeight: "1.6", color: "var(--text-secondary)" }}>
                  {feature.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default Features;
