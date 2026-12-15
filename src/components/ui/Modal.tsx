"use client";
import React, { useEffect } from "react";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const Modal = ({
  isOpen,
  onClose,
  title,
  children,
  footer,
}: ModalProps) => {
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };

    if (isOpen) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleEscape);
    }

    return () => {
      document.body.style.overflow = "unset";
      window.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content animate-scale-in"
        onClick={(e) => e.stopPropagation()}
        style={{ position: "relative" }}
      >
        <button
          onClick={onClose}
          style={{
            position: "absolute",
            top: "var(--space-4)",
            right: "var(--space-4)",
            color: "var(--text-secondary)",
            fontSize: "1.5rem",
            lineHeight: 1,
          }}
          aria-label="Close modal"
        >
          &times;
        </button>

        <h3 className="heading-4" style={{ marginBottom: "var(--space-4)" }}>
          {title}
        </h3>

        <div style={{ marginBottom: "var(--space-6)" }}>{children}</div>

        {footer && (
          <div
            className="flex justify-end gap-3"
            style={{
              borderTop: "1px solid var(--border-subtle)",
              paddingTop: "var(--space-4)",
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

export default Modal;
