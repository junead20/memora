import prisma from "@/lib/prisma";

// Public registration lookup: reveals only approved workspace and team names for
// the supplied corporate email domain.
export async function GET(req: Request) {
  const domain = new URL(req.url).searchParams.get("domain")?.trim().toLowerCase().replace(/^@/, "");
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
    return Response.json({ error: "Enter a valid organization email domain" }, { status: 400 });
  }
  const organization = await prisma.organization.findUnique({
    where: { emailDomain: domain },
    select: {
      id: true,
      name: true,
      teams: {
        where: { status: "APPROVED" },
        select: { id: true, name: true, projectName: true, department: true },
        orderBy: [{ name: "asc" }],
      },
    },
  });
  if (!organization) return Response.json({ error: "No workspace is registered for this email domain" }, { status: 404 });
  return Response.json({ organization: { id: organization.id, name: organization.name }, teams: organization.teams });
}
