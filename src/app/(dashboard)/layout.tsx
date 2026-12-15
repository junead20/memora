// Server-side guard for every dashboard route (defense in depth on top of the proxy
// and the per-route session checks). Renders the client shell only for signed-in
// members of an organization.
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import DashboardShell from "@/components/layout/DashboardShell";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user?.id || !session.user.orgId) {
    redirect("/login");
  }

  return <DashboardShell>{children}</DashboardShell>;
}
