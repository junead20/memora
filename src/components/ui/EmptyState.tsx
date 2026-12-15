"use client";

// Consistent empty state with optional action.
import React from "react";
import Button from "./Button";

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  message?: string;
  action?: { label: string; onClick: () => void };
}

export default function EmptyState({ icon, title, message, action }: EmptyStateProps) {
  return (
    <div
      className="glass"
      style={{
        padding: "var(--space-12) var(--space-6)",
        textAlign: "center",
        borderRadius: "var(--radius-lg)",
      }}
    >
      {icon && (
        <div style={{ color: "var(--text-muted)", display: "flex", justifyContent: "center", marginBottom: "var(--space-4)" }}>
          {icon}
        </div>
      )}
      <h3 className="heading-4" style={{ fontSize: "var(--text-lg)", marginBottom: "var(--space-2)" }}>
        {title}
      </h3>
      {message && (
        <p className="text-secondary" style={{ fontSize: "var(--text-sm)", maxWidth: "420px", margin: "0 auto var(--space-6) auto" }}>
          {message}
        </p>
      )}
      {action && (
        <Button onClick={action.onClick} className="btn-primary">
          {action.label}
        </Button>
      )}
    </div>
  );
}
