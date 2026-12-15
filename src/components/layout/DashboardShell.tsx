"use client";

// Client dashboard chrome: sidebar + header + content area.
// Wrapped by the server layout, which has already verified the session.
import React, { useState } from "react";
import Sidebar from "@/components/layout/Sidebar";
import Header from "@/components/layout/Header";

export default function DashboardShell({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        background: "var(--bg-primary)",
        color: "var(--text-primary)",
        position: "relative",
      }}
    >
      <Sidebar isOpen={sidebarOpen} setIsOpen={setSidebarOpen} />

      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          minHeight: "100vh",
          marginLeft: "var(--sidebar-width)",
          transition: "margin var(--transition-base)",
        }}
        className="main-layout-content"
      >
        <Header setSidebarOpen={setSidebarOpen} />
        <main
          style={{
            flex: 1,
            padding: "var(--space-6)",
            width: "100%",
            maxWidth: "var(--max-content-width)",
            margin: "0 auto",
          }}
        >
          {children}
        </main>
      </div>

      <style jsx global>{`
        @media (max-width: 768px) {
          .main-layout-content {
            margin-left: 0 !important;
          }
        }
      `}</style>
    </div>
  );
}
