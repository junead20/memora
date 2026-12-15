"use client";

// Promise-based confirm dialog — replaces native window.confirm().
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import Button from "./Button";
import { AlertTriangle } from "lucide-react";

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

interface PendingState extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<PendingState | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback<ConfirmFn>((options) => {
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setPending({ ...options, resolve });
    });
  }, []);

  const settle = (value: boolean) => {
    pending?.resolve(value);
    resolver.current = null;
    setPending(null);
  };

  const value = useMemo(() => confirm, [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      {pending && (
        <div className="modal-overlay" onClick={() => settle(false)}>
          <div
            className="modal-content animate-scale-in"
            onClick={(e) => e.stopPropagation()}
            role="alertdialog"
            aria-modal="true"
            aria-label={pending.title}
            style={{ maxWidth: "420px", padding: "var(--space-6)" }}
          >
            <div className="flex items-start gap-3" style={{ marginBottom: "var(--space-4)" }}>
              <div
                style={{
                  background: pending.danger ? "var(--accent-danger-subtle)" : "var(--accent-warning-subtle)",
                  color: pending.danger ? "var(--accent-danger)" : "var(--accent-warning)",
                  padding: "var(--space-2)",
                  borderRadius: "var(--radius-md)",
                  display: "flex",
                }}
              >
                <AlertTriangle style={{ width: 20, height: 20 }} />
              </div>
              <div>
                <h3 className="heading-4" style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-1)" }}>
                  {pending.title}
                </h3>
                <p className="text-secondary" style={{ fontSize: "var(--text-sm)", lineHeight: 1.5 }}>
                  {pending.message}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => settle(false)}>
                Cancel
              </Button>
              <Button
                className={pending.danger ? "btn-danger" : "btn-primary"}
                onClick={() => settle(true)}
              >
                {pending.confirmLabel ?? "Confirm"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error("useConfirm must be used inside <ConfirmProvider>");
  return ctx;
}
