// Suggested opening questions for an empty chat, derived from the organization's
// most recent approved documents so they are always answerable.
import { requireOrgUser } from "@/lib/api";
import { libraryWhere } from "@/lib/access";
import { truncate } from "@/lib/utils";
import prisma from "@/lib/prisma";

const GENERIC = [
  "What is the process for requesting a refund?",
  "Who should I contact about access or credentials?",
  "Summarize our remote work policy.",
  "What should I do if an incident is reported?",
];

const TEMPLATES: ((title: string) => string)[] = [
  (t) => `Summarize the key points of "${t}".`,
  (t) => `What are the main steps described in "${t}"?`,
  (t) => `Who wrote "${t}", and what is it about?`,
  (t) => `What should a new hire know about "${t}"?`,
];

export async function GET() {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;

  const recent = await prisma.document.findMany({
    where: { AND: [libraryWhere(guard.user), { status: "APPROVED" }] },
    orderBy: { createdAt: "desc" },
    take: 4,
    select: { title: true },
  });

  const suggestions =
    recent.length >= 2
      ? recent.map((d, i) => TEMPLATES[i % TEMPLATES.length](truncate(d.title, 60)))
      : GENERIC;

  return Response.json({ suggestions, hasDocuments: recent.length > 0 });
}
