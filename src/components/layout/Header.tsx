"use client";

import React, { useState, useEffect } from "react";
import { Menu, Calendar, Sparkles, Bell, ShieldCheck } from "lucide-react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import ThemeToggle from "@/components/ui/ThemeToggle";
import Badge from "@/components/ui/Badge";

interface HeaderProps {
  setSidebarOpen: (open: boolean) => void;
}

export const Header = ({ setSidebarOpen }: HeaderProps) => {
  const { data: session } = useSession();
  const router = useRouter();
  const role = (session?.user as { role?: string } | undefined)?.role;
  const isAdmin = role === "ADMIN";

  const [notificationCount, setNotificationCount] = useState(0);
  const [roleRequestCount, setRoleRequestCount] = useState(0);

  useEffect(() => {
    if (!isAdmin) return;

    const fetchNotifications = async () => {
      try {
        const res = await fetch("/api/notifications?limit=20");
        if (res.ok) {
          const data = await res.json();
          setNotificationCount(data.total || 0);
        }
      } catch (error) {
        console.error("Failed to fetch notifications:", error);
      }
    };

    const fetchRoleRequests = async () => {
      try {
        const res = await fetch("/api/team/role-requests");
        if (res.ok) {
          const data = await res.json();
          setRoleRequestCount(data.requests?.length || 0);
        }
      } catch (error) {
        console.error("Failed to fetch role requests:", error);
      }
    };

    fetchNotifications();
    fetchRoleRequests();
    
    // Poll for updates every 60 seconds
    const interval = setInterval(() => {
      fetchNotifications();
      fetchRoleRequests();
    }, 60000);
    
    return () => clearInterval(interval);
  }, [isAdmin]);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
  };

  const getFormattedDate = () => {
    return new Date().toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  };

  return (
    <header
      className="glass"
      style={{
        height: "var(--header-height)",
        borderBottom: "1px solid var(--border-subtle)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 var(--space-6)",
        position: "sticky",
        top: 0,
        zIndex: 100,
      }}
    >
      {/* Mobile Toggle Button & Greeting */}
      <div className="flex items-center gap-4">
        <button
          className="hide-desktop btn-icon"
          onClick={() => setSidebarOpen(true)}
          style={{
            color: "var(--text-secondary)",
            background: "var(--surface-pill)",
            borderRadius: "var(--radius-sm)",
          }}
          aria-label="Open navigation sidebar"
        >
          <Menu style={{ width: "20px", height: "20px" }} />
        </button>

        <div className="flex items-center gap-2">
          <span style={{ fontSize: "var(--text-base)", fontWeight: 600 }}>
            {getGreeting()}, {session?.user?.name?.split(" ")[0] || "Team Member"}
          </span>
          <span style={{ display: "inline-flex" }} title="AI Connected">
            <Sparkles style={{ width: "14px", height: "14px", color: "var(--accent-secondary)" }} />
          </span>
        </div>
      </div>

      {/* Theme toggle + Role Requests + Notifications + Date display */}
      <div className="flex items-center gap-3">
        {isAdmin && roleRequestCount > 0 && (
          <button
            onClick={() => router.push("/team/role-requests")}
            className="btn-icon"
            style={{
              position: "relative",
              color: "var(--text-secondary)",
              background: "var(--surface-pill)",
              borderRadius: "var(--radius-sm)",
            }}
            aria-label={`${roleRequestCount} pending role requests`}
            title={`${roleRequestCount} pending manager role request${roleRequestCount > 1 ? 's' : ''}`}
          >
            <ShieldCheck style={{ width: "18px", height: "18px" }} />
            {roleRequestCount > 0 && (
              <span
                style={{
                  position: "absolute",
                  top: "-4px",
                  right: "-4px",
                  background: "var(--accent-warning)",
                  color: "white",
                  borderRadius: "50%",
                  width: "16px",
                  height: "16px",
                  fontSize: "10px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 600,
                }}
              >
                {roleRequestCount > 9 ? "9+" : roleRequestCount}
              </span>
            )}
          </button>
        )}
        {isAdmin && notificationCount > 0 && (
          <button
            onClick={() => router.push("/knowledge")}
            className="btn-icon"
            style={{
              position: "relative",
              color: "var(--text-secondary)",
              background: "var(--surface-pill)",
              borderRadius: "var(--radius-sm)",
            }}
            aria-label={`${notificationCount} new document uploads`}
            title={`${notificationCount} new document uploads from team members`}
          >
            <Bell style={{ width: "18px", height: "18px" }} />
            {notificationCount > 0 && (
              <span
                style={{
                  position: "absolute",
                  top: "-4px",
                  right: "-4px",
                  background: "var(--accent-danger)",
                  color: "white",
                  borderRadius: "50%",
                  width: "16px",
                  height: "16px",
                  fontSize: "10px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 600,
                }}
              >
                {notificationCount > 9 ? "9+" : notificationCount}
              </span>
            )}
          </button>
        )}
        <ThemeToggle showLabel />
        <div
          className="hide-mobile"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "var(--space-2)",
            color: "var(--text-secondary)",
            fontSize: "var(--text-xs)",
            background: "var(--surface-pill)",
            padding: "var(--space-2) var(--space-3)",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <Calendar style={{ width: "14px", height: "14px" }} />
          {getFormattedDate()}
        </div>
      </div>
    </header>
  );
};

export default Header;
