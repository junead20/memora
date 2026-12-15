"use client";

// Lightweight toast system — no dependencies, promise-free, auto-dismissing.
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";

export type ToastVariant = "success" | "error" | "info";

interface ToastItem {
  id: number;
  variant: ToastVariant;
  message: string;
}

interface ToastContextValue {
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const ICONS: Record<ToastVariant, React.ReactNode> = {
  success: <CheckCircle2 style={{ width: 16, height: 16, flexShrink: 0 }} />,
  error: <AlertTriangle style={{ width: 16, height: 16, flexShrink: 0 }} />,
  info: <Info style={{ width: 16, height: 16, flexShrink: 0 }} />,
};

const COLORS: Record<ToastVariant, { border: string; color: string }> = {
  success: { border: "hsla(160, 80%, 55%, 0.4)", color: "var(--accent-success)" },
  error: { border: "hsla(0, 85%, 62%, 0.4)", color: "var(--accent-danger)" },
  info: { border: "hsla(200, 95%, 60%, 0.4)", color: "var(--accent-secondary)" },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const push = useCallback((variant: ToastVariant, message: string) => {
    const id = ++counter.current;
    setToasts((prev) => [...prev.slice(-3), { id, variant, message }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4500);
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      success: (m) => push("success", m),
      error: (m) => push("error", m),
      info: (m) => push("info", m),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        style={{
          position: "fixed",
          bottom: "var(--space-6)",
          right: "var(--space-6)",
          display: "flex",
          flexDirection: "column",
          gap: "var(--space-2)",
          zIndex: "var(--z-toast)",
          maxWidth: "360px",
        }}
        role="status"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="glass-dense animate-fade-in-up"
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: "var(--space-2)",
              padding: "var(--space-3) var(--space-4)",
              borderRadius: "var(--radius-md)",
              borderLeft: `3px solid ${COLORS[toast.variant].border}`,
              color: COLORS[toast.variant].color,
              fontSize: "var(--text-sm)",
              boxShadow: "var(--shadow-lg)",
            }}
          >
            {ICONS[toast.variant]}
            <span style={{ flex: 1, color: "var(--text-primary)", lineHeight: 1.45 }}>{toast.message}</span>
            <button
              onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
              aria-label="Dismiss notification"
              style={{ color: "var(--text-muted)", padding: 0 }}
            >
              <X style={{ width: 14, height: 14 }} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}
