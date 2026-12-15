// Public invite landing — forwards to the registration form with the token.
import { redirect } from "next/navigation";

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  redirect(`/register?invite=${encodeURIComponent(token)}`);
}
