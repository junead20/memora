"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import type { Session } from "next-auth";
import {
  MessageSquare,
  BookOpen,
  Users,
  BarChart2,
  Settings,
  LogOut,
  FolderUp,
  ShieldCheck,
  X,
} from "lucide-react";
import MemoraLogo from "@/components/ui/MemoraLogo";

interface SidebarProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
}

// Sidebar reads the augmented session user (role/department are part of the JWT session).
type MemoraSessionUser = NonNullable<Session["user"]>;

export const Sidebar = ({ isOpen, setIsOpen }: SidebarProps) => {
  const pathname = usePathname();
  const { data: session } = useSession();

  const user = session?.user as MemoraSessionUser | undefined;
  const userRole = user?.role;
  const userDepartment = user?.department;

  const navItems = [
    { name: "AI Assistant", href: "/chat", icon: MessageSquare },
    { name: "Knowledge Library", href: "/knowledge", icon: BookOpen },
    { name: "Upload", href: "/knowledge/upload", icon: FolderUp },
    ...(userRole === "ADMIN" ? [{ name: "Review Queue", href: "/knowledge/approvals", icon: ShieldCheck }] : []),
    { name: "Teams & Projects", href: "/team", icon: Users },
    ...(userRole === "ADMIN" ? [{ name: "Analytics", href: "/analytics", icon: BarChart2 }] : []),
    { name: "Settings", href: "/settings", icon: Settings },
  ];

  const handleSignOut = () => {
    signOut({ callbackUrl: "/" });
  };

  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div
          className="hide-desktop"
          onClick={() => setIsOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "var(--bg-overlay)",
            zIndex: 150,
            backdropFilter: "blur(4px)",
          }}
        />
      )}

      <aside
        className="glass"
        style={{
          position: "fixed",
          top: 0,
          bottom: 0,
          left: 0,
          width: "var(--sidebar-width)",
          zIndex: 200,
          display: "flex",
          flexDirection: "column",
          borderRight: "1px solid var(--border-subtle)",
          transform: isOpen ? "translateX(0)" : "translateX(-100%)",
          transition: "transform var(--transition-base)",
        }}
        // Apply responsive override style dynamically
      >
        {/* Sidebar Header / Logo */}
        <div
          style={{
            height: "var(--header-height)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 var(--space-5)",
            borderBottom: "1px solid var(--border-subtle)",
          }}
        >
          <Link href="/chat" style={{ textDecoration: "none" }}>
            <MemoraLogo size={32} showText={true} />
          </Link>
          <button
            type="button"
            className="hide-desktop btn-ghost btn-icon"
            onClick={() => setIsOpen(false)}
            aria-label="Close navigation sidebar"
            style={{ color: "var(--text-muted)" }}
          >
            <X style={{ width: 18, height: 18 }} />
          </button>
        </div>

        {/* User Card */}
        {session?.user && (
          <div
            style={{
              padding: "var(--space-4) var(--space-6)",
              borderBottom: "1px solid var(--border-subtle)",
              background: "var(--surface-subtle)",
            }}
          >
            <div style={{ fontSize: "var(--text-sm)", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>
              {session.user.name || "Team Member"}
            </div>
            <div style={{ fontSize: "11px", color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis" }}>
              {session.user.email}
            </div>
            {/* Show Role & Dept Tag */}
            <div className="flex gap-1" style={{ marginTop: "var(--space-2)", flexWrap: "wrap" }}>
              <span className={`badge ${userRole === "ADMIN" ? "badge-danger" : userRole === "MANAGER" ? "badge-warning" : "badge-primary"}`} style={{ fontSize: "9px", gap: "3px" }}>
                {userRole === "ADMIN" && <ShieldCheck style={{ width: 10, height: 10 }} />}
                {userRole || "MEMBER"}
              </span>
              {userDepartment && (
                <span className="badge badge-secondary" style={{ fontSize: "9px" }}>
                  {userDepartment}
                </span>
              )}
              {(user as MemoraSessionUser & { roleApproved?: boolean })?.roleApproved === false && (
                <span className="badge badge-warning" style={{ fontSize: "9px" }} title="Manager role pending approval">
                  Pending
                </span>
              )}
            </div>
          </div>
        )}

        {/* Navigation List */}
        <nav style={{ flex: 1, padding: "var(--space-6) var(--space-3)", display: "flex", flexDirection: "column", gap: "6px" }}>
          {navItems.map((item) => {
            const Icon = item.icon;
            // Fix: Check exact path match or startsWith, but exclude child routes from parent highlighting
            let isActive = pathname === item.href;
            
            // Special case: Don't highlight Knowledge Library when on Upload or Approvals
            if (item.href === "/knowledge" && (pathname.startsWith("/knowledge/") && pathname !== "/knowledge")) {
              isActive = false;
            }
            // For other routes, check if path starts with href (but not for /chat to avoid matching /chat/*)
            else if (item.href !== "/chat" && item.href !== "/knowledge" && pathname.startsWith(item.href)) {
              isActive = true;
            }

            return (
              <Link key={item.href} href={item.href} passHref>
                <div
                  onClick={() => setIsOpen(false)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "var(--space-3)",
                    padding: "var(--space-3) var(--space-4)",
                    borderRadius: "var(--radius-md)",
                    fontSize: "var(--text-sm)",
                    fontWeight: 500,
                    color: isActive ? "var(--text-primary)" : "var(--text-secondary)",
                    background: isActive ? "var(--accent-primary-subtle)" : "transparent",
                    border: isActive ? "1px solid hsla(265, 90%, 65%, 0.2)" : "1px solid transparent",
                    cursor: "pointer",
                    transition: "all var(--transition-fast)",
                  }}
                  className={!isActive ? "btn-ghost" : undefined}
                >
                  <Icon
                    style={{
                      width: "18px",
                      height: "18px",
                      color: isActive ? "var(--accent-primary)" : "var(--text-muted)",
                    }}
                  />
                  {item.name}
                </div>
              </Link>
            );
          })}
        </nav>

        {/* Sidebar Footer / Sign Out */}
        <div style={{ padding: "var(--space-4) var(--space-3)", borderTop: "1px solid var(--border-subtle)" }}>
          <button
            onClick={handleSignOut}
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              gap: "var(--space-3)",
              padding: "var(--space-3) var(--space-4)",
              borderRadius: "var(--radius-md)",
              fontSize: "var(--text-sm)",
              fontWeight: 500,
              color: "var(--accent-danger)",
              cursor: "pointer",
              textAlign: "left",
            }}
            className="btn-ghost"
          >
            <LogOut style={{ width: "18px", height: "18px" }} />
            Sign Out
          </button>
        </div>
      </aside>

      {/* CSS layout override to handle responsive displays */}
      <style jsx global>{`
        @media (min-width: 769px) {
          aside {
            transform: translateX(0) !important;
          }
        }
      `}</style>
    </>
  );
};

export default Sidebar;
