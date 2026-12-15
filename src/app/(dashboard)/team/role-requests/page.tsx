"use client";

// Admin page to approve/reject manager role requests
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import EmptyState from "@/components/ui/EmptyState";
import Modal from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { useSession } from "next-auth/react";
import { useApi } from "@/hooks/useApi";
import { ShieldCheck, UserCheck, UserX, Clock, ChevronLeft } from "lucide-react";
import { DEPARTMENT_LABELS, relativeTime } from "@/lib/utils";

interface RoleRequest {
  id: string;
  name: string | null;
  email: string;
  role: string;
  requestedRole: string;
  department: string;
  createdAt: string;
}

export default function RoleRequestsPage() {
  const toast = useToast();
  const router = useRouter();
  const { data: session } = useSession();
  const isAdmin = (session?.user as { role?: string } | undefined)?.role === "ADMIN";

  const { data, loading, reload } = useApi<{ requests: RoleRequest[] }>("/api/team/role-requests");
  const requests = data?.requests ?? [];

  const [processing, setProcessing] = useState<string | null>(null);
  const [showRejectModal, setShowRejectModal] = useState<RoleRequest | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  if (!isAdmin) {
    return (
      <div>
        <EmptyState
          icon={<ShieldCheck style={{ width: 48, height: 48 }} />}
          title="Admin Access Required"
          message="Only administrators can manage role requests."
        />
      </div>
    );
  }

  const handleApprove = async (request: RoleRequest) => {
    setProcessing(request.id);
    try {
      const res = await fetch("/api/team/role-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: request.id, action: "approve" }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to approve role request");

      toast.success(data.message || "Role request approved");
      reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to approve role request");
    } finally {
      setProcessing(null);
    }
  };

  const handleReject = async () => {
    if (!showRejectModal) return;

    setProcessing(showRejectModal.id);
    try {
      const res = await fetch("/api/team/role-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: showRejectModal.id,
          action: "reject",
          reason: rejectReason || "No reason provided",
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reject role request");

      toast.success(data.message || "Role request rejected");
      setShowRejectModal(null);
      setRejectReason("");
      reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to reject role request");
    } finally {
      setProcessing(null);
    }
  };

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: "var(--space-6)", display: "flex", alignItems: "center", gap: "var(--space-4)" }}>
        <Button variant="secondary" onClick={() => router.push("/team")} className="btn-icon">
          <ChevronLeft style={{ width: 18, height: 18 }} />
        </Button>
        <div>
          <h1 className="heading-3" style={{ marginBottom: "var(--space-2)" }}>
            Role Requests
          </h1>
          <p className="text-secondary">
            Review and approve manager role requests from team members
          </p>
        </div>
      </div>

      {/* Requests List */}
      {loading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
          {[...Array(3)].map((_, i) => (
            <div key={i} className="skeleton" style={{ height: "120px", borderRadius: "var(--radius-lg)" }} />
          ))}
        </div>
      ) : requests.length === 0 ? (
        <EmptyState
          icon={<UserCheck style={{ width: 48, height: 48 }} />}
          title="No Pending Requests"
          message="All role requests have been processed. When employees request manager access, they'll appear here for approval."
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
          {requests.map((request) => (
            <Card
              key={request.id}
              variant="glass"
              style={{ padding: "var(--space-6)", display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "var(--space-6)" }}
            >
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginBottom: "var(--space-2)" }}>
                  <h3 className="heading-4" style={{ fontSize: "var(--text-lg)" }}>
                    {request.name || request.email}
                  </h3>
                  <Badge variant="warning">
                    <Clock style={{ width: 10, height: 10 }} />
                    Pending
                  </Badge>
                </div>

                <div style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", marginBottom: "var(--space-3)" }}>
                  {request.email}
                </div>

                <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
                  <div style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
                    <span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>Current Role:</span>{" "}
                    <Badge variant="secondary" style={{ marginLeft: "4px" }}>
                      {request.role}
                    </Badge>
                  </div>
                  <div style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
                    <span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>Requested:</span>{" "}
                    <Badge variant="warning" style={{ marginLeft: "4px" }}>
                      <ShieldCheck style={{ width: 10, height: 10 }} />
                      {request.requestedRole}
                    </Badge>
                  </div>
                  <div style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
                    <span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>Department:</span>{" "}
                    <Badge variant="primary" style={{ marginLeft: "4px" }}>
                      {DEPARTMENT_LABELS[request.department] || request.department}
                    </Badge>
                  </div>
                  <div style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
                    <span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>Requested:</span>{" "}
                    {relativeTime(request.createdAt)}
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", gap: "var(--space-2)", flexShrink: 0 }}>
                <Button
                  variant="primary"
                  onClick={() => handleApprove(request)}
                  isLoading={processing === request.id}
                  disabled={!!processing}
                >
                  <UserCheck style={{ width: 16, height: 16 }} />
                  Approve
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => setShowRejectModal(request)}
                  disabled={!!processing}
                >
                  <UserX style={{ width: 16, height: 16 }} />
                  Reject
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Reject Modal */}
      <Modal
        isOpen={showRejectModal !== null}
        onClose={() => {
          setShowRejectModal(null);
          setRejectReason("");
        }}
        title="Reject Role Request"
        footer={
          <div className="flex gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setShowRejectModal(null);
                setRejectReason("");
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={handleReject}
              isLoading={!!processing}
            >
              <UserX style={{ width: 16, height: 16 }} />
              Reject Request
            </Button>
          </div>
        }
      >
        {showRejectModal && (
          <div>
            <p className="text-secondary" style={{ marginBottom: "var(--space-4)" }}>
              Rejecting {showRejectModal.name || showRejectModal.email}&apos;s request for {showRejectModal.requestedRole} role.
              They will keep their current {showRejectModal.role} role.
            </p>

            <div className="flex flex-col gap-1">
              <label style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>
                Reason (optional)
              </label>
              <textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Explain why this request is being rejected..."
                rows={4}
                style={{
                  width: "100%",
                  padding: "var(--space-3)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border-subtle)",
                  background: "var(--surface-sunken)",
                  color: "var(--text-primary)",
                  fontSize: "var(--text-sm)",
                  resize: "vertical",
                }}
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
