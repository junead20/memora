"use client";

import React, { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/theme/ThemeProvider";

const emptySubscribe = () => () => {};

interface ThemeToggleProps {
  showLabel?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export function ThemeToggle({ showLabel = false, className = "", style }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const isDark = mounted ? theme === "dark" : true;
  const label = isDark ? "Switch to light mode" : "Switch to dark mode";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className={`btn btn-secondary ${showLabel ? "btn-sm" : "btn-icon"} ${className}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "var(--space-2)",
        background: "var(--surface-pill)",
        border: "1px solid var(--border-subtle)",
        color: "var(--text-primary)",
        height: "34px",
        minWidth: showLabel ? undefined : "34px",
        padding: showLabel ? "0 var(--space-3)" : "0",
        borderRadius: "var(--radius-md)",
        ...style,
      }}
    >
      {isDark ? (
        <Sun style={{ width: "16px", height: "16px", color: "var(--accent-warning)" }} />
      ) : (
        <Moon style={{ width: "16px", height: "16px", color: "var(--accent-primary)" }} />
      )}
      {showLabel && (
        <span style={{ fontSize: "var(--text-xs)", fontWeight: 600 }}>
          {isDark ? "Light" : "Dark"}
        </span>
      )}
    </button>
  );
}

export default ThemeToggle;
