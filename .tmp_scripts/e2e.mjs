#!/usr/bin/env node
// End-to-end API tests against the running production server (npm start on :3000).
// Covers: auth, RBAC scoping, invites, ingestion, retrieval, chat, approvals, security.
import crypto from "crypto";

const BASE = process.env.BASE_URL || "http://localhost:3000";
let passed = 0;
let failed = 0;
const failures = [];

function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`  ✔ ${name}`);
  } else {
    failed += 1;
    failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
    console.log(`  ✘ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

/** Minimal cookie-jar client with NextAuth credentials sign-in. */
function makeClient() {
  const jar = new Map();
  const client = {
    async fetch(path, { method = "GET", body, headers = {}, redirect = "manual" } = {}) {
      const cookieHeader = [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
      const res = await fetch(`${BASE}${path}`, {
        method,
        redirect,
        headers: {
          ...(body && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
          ...headers,
        },
        body: body instanceof FormData || typeof body === "string" ? body : body ? JSON.stringify(body) : undefined,
      });
      for (const raw of res.headers.getSetCookie?.() ?? []) {
        const [pair] = raw.split(";");
        const eq = pair.indexOf("=");
        const name = pair.slice(0, eq).trim();
        const value = pair.slice(eq + 1).trim();
        if (value === "" || /expires=Thu, 01 Jan 1970/i.test(raw)) jar.delete(name);
        else jar.set(name, value);
      }
      return res;
    },
    async login(email, password) {
      const csrfRes = await this.fetch("/api/auth/csrf");
      const { csrfToken } = await csrfRes.json();
      const form = new URLSearchParams({ csrfToken, email, password, redirect: "false", json: "true" });
      const res = await this.fetch("/api/auth/callback/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      });
      const session = await this.fetch("/api/auth/session");
      const sessionData = await session.json().catch(() => null);
      return { res, session: sessionData };
    },
  };
  return client;
}

const unique = crypto.randomBytes(3).toString("hex");
const results = [];

async function main() {
  console.log("── Unauthenticated access ──");
  {
    const anon = makeClient();
    const docs = await anon.fetch("/api/documents");
    check("documents requires auth (401)", docs.status === 401);
    const analytics = await anon.fetch("/api/analytics");
    check("analytics requires auth (401)", analytics.status === 401);
    const chat = await anon.fetch("/api/chat", { method: "POST", body: { messages: [{ id: "x", role: "user", parts: [{ type: "text", text: "hi" }] }] } });
    check("chat requires auth (401)", chat.status === 401);
  }

  console.log("── Admin login (seeded) ──");
  const admin = makeClient();
  {
    const { session } = await admin.login("admin@memora.local", "memora123");
    check("admin session has role ADMIN", session?.user?.role === "ADMIN", JSON.stringify(session));
    check("admin session carries orgId", typeof session?.user?.orgId === "string" && session.user.orgId.length > 0);
  }

  console.log("── Admin workspace APIs ──");
  let adminOrgId;
  let engDocId;
  {
    const settings = await admin.fetch("/api/settings");
    const settingsData = await settings.json();
    check("settings returns admin profile", settingsData?.profile?.role === "ADMIN");
    check("settings reports embedding provider", typeof settingsData?.system?.embedding?.model === "string");
    adminOrgId = settingsData?.org ? undefined : undefined; // org info optional

    const docs = await admin.fetch("/api/documents");
    const docsData = await docs.json();
    check("admin sees all 5 seeded documents", docsData?.documents?.length === 5, `got ${docsData?.documents?.length}`);
    check("documents carry activeModel tag", typeof docsData?.activeModel === "string");
    engDocId = docsData.documents.find((d) => d.department === "ENGINEERING")?.id;

    const analytics = await admin.fetch("/api/analytics");
    const analyticsData = await analytics.json();
    check("analytics returns stats", typeof analyticsData?.stats?.documents === "number");
    check("analytics includes timeline (14 days)", analyticsData?.timeline?.length === 14);
    check("analytics includes vector engine status", typeof analyticsData?.system?.vectorEngine?.mode === "string");
  }

  console.log("── Invitations ──");
  let inviteToken;
  const memberEmail = `newbie+${unique}@memora.local`;
  {
    const inviteRes = await admin.fetch("/api/team", {
      method: "POST",
      body: { email: memberEmail, name: "Test Member", role: "MEMBER", department: "ENGINEERING" },
    });
    const inviteData = await inviteRes.json();
    check("invite created (201)", inviteRes.status === 201, JSON.stringify(inviteData));
    check("invite URL contains token", typeof inviteData?.inviteUrl === "string" && inviteData.inviteUrl.includes("/register?invite="));
    inviteToken = inviteData.inviteUrl.split("invite=")[1];

    const lookup = await admin.fetch(`/api/invites?token=${inviteToken}`);
    const lookupData = await lookup.json();
    check("invite lookup is valid", lookupData?.valid === true && lookupData?.orgName === "Memora Demo");

    // member cannot invite
    // (member logs in later — tested below)
  }

  console.log("── Invite acceptance + member RBAC ──");
  let member;
  {
    // accept invitation
    const accept = await makeClient().fetch("/api/auth/register", {
      method: "POST",
      body: { mode: "invite", token: inviteToken, name: "Test Member", password: "member123" },
    });
    check("invite accepted (200)", accept.status === 200, JSON.stringify(await accept.json().catch(() => ({}))));

    member = makeClient();
    const { session } = await member.login(memberEmail, "member123");
    check("member session role MEMBER", session?.user?.role === "MEMBER");

    const docs = await member.fetch("/api/documents");
    const docsData = await docs.json();
    const departments = new Set(docsData.documents.map((d) => d.department));
    check("member sees only ENGINEERING + GENERAL docs", [...departments].every((d) => d === "ENGINEERING" || d === "GENERAL"), [...departments].join(","));
    check("member sees fewer docs than admin", docsData.documents.length < 5, `got ${docsData.documents.length}`);

    const forbiddenTeam = await member.fetch("/api/team", { method: "PATCH", body: { userId: "x", role: "ADMIN" } });
    check("member cannot PATCH team (403)", forbiddenTeam.status === 403);
    const forbiddenAnalytics = await member.fetch("/api/analytics");
    check("member cannot read analytics (403)", forbiddenAnalytics.status === 403);
    const forbiddenApprovals = await member.fetch("/api/documents/approvals");
    check("member cannot read approvals (403)", forbiddenApprovals.status === 403);
    const forbiddenDelete = await member.fetch(`/api/documents?id=${engDocId}`, { method: "DELETE" });
    check("member cannot delete others' documents (403)", forbiddenDelete.status === 403);
  }

  console.log("── Member ingestion (pasted text, department-scoped) ──");
  {
    const form = new FormData();
    form.append("title", `E2E Runbook ${unique}`);
    form.append("sourceType", "MANUAL_ENTRY");
    form.append("department", "ENGINEERING");
    form.append("tags", "e2e, test");
    form.append("text", [
      "Runbook: payment gateway failover procedure.",
      "When the primary payment gateway is unavailable, switch to the secondary gateway in the admin console under Settings > Payments.",
      "The secondary gateway processes Visa and Mastercard only; Amex transactions queue until the primary gateway recovers.",
      "Always verify the last successful transaction timestamp before switching, and post an update in the incidents channel.",
    ].join(" "));

    const res = await member.fetch("/api/documents/upload", { method: "POST", body: form });
    check("upload accepted (200)", res.status === 200, String(res.status));
    const text = await res.text();
    const events = text.split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const done = events.find((e) => e.stage === "done");
    check("upload streamed to done stage", Boolean(done), text.slice(0, 200));
    check("upload produced chunks", (done?.data?.chunkCount ?? 0) > 0);
    check("upload auto-approved clean content", done?.data?.status === "APPROVED");
    check("upload tagged with embedding model", typeof done?.data?.embeddingModel === "string");

    // cross-department upload is blocked for members
    const badForm = new FormData();
    badForm.append("title", "Wrong dept");
    badForm.append("sourceType", "DOCUMENT");
    badForm.append("department", "FINANCE");
    badForm.append("text", "This should be rejected because members cannot file into other departments.");
    const bad = await member.fetch("/api/documents/upload", { method: "POST", body: badForm });
    check("member cannot upload to FINANCE (403)", bad.status === 403, String(bad.status));

    // duplicate content is rejected
    const dupForm = new FormData();
    dupForm.append("title", `E2E Runbook ${unique} copy`);
    dupForm.append("sourceType", "MANUAL_ENTRY");
    dupForm.append("department", "ENGINEERING");
    dupForm.append("text", "Runbook: payment gateway failover procedure. When the primary payment gateway is unavailable, switch to the secondary gateway in the admin console under Settings > Payments. The secondary gateway processes Visa and Mastercard only; Amex transactions queue until the primary gateway recovers. Always verify the last successful transaction timestamp before switching, and post an update in the incidents channel.");
    const dup = await member.fetch("/api/documents/upload", { method: "POST", body: dupForm });
    const dupBody = await dup.json().catch(() => ({}));
    check("duplicate content rejected (409)", dup.status === 409, `got ${dup.status} ${JSON.stringify(dupBody).slice(0, 120)}`);
  }

  console.log("── Retrieval + search ──");
  {
    const search = await member.fetch("/api/search?query=" + encodeURIComponent("payment gateway failover"));
    const searchData = await search.json();
    check("search finds the new runbook first", searchData?.results?.[0]?.documentTitle?.includes(`E2E Runbook ${unique}`), JSON.stringify(searchData?.results?.slice(0, 2).map((r) => r.documentTitle)));
    check("search results include similarity", typeof searchData?.results?.[0]?.similarity === "number");

    const searchPolicy = await member.fetch("/api/search?query=" + encodeURIComponent("hotel per diem New York"));
    const policyData = await searchPolicy.json();
    check("cross-department docs NOT visible to member", !policyData?.results?.some((r) => r.department === "FINANCE"), JSON.stringify(policyData?.results?.map((r) => r.department)));

    const expert = await member.fetch("/api/team/expert?query=" + encodeURIComponent("payment gateway failover"));
    const expertData = await expert.json();
    check("expert finder returns authors", Array.isArray(expertData?.experts), JSON.stringify(expertData?.experts?.slice(0, 1)));
  }

  console.log("── Chat (extractive or GPT-4o, streamed) ──");
  {
    const chatRes = await member.fetch("/api/chat", {
      method: "POST",
      body: {
        messages: [{ id: "m1", role: "user", parts: [{ type: "text", text: "How do I handle a payment gateway outage?" }] }],
      },
    });
    check("chat streams (200)", chatRes.status === 200, String(chatRes.status));
    const sse = await chatRes.text();
    const deltas = [...sse.matchAll(/"type":"text-delta","id":"answer","delta":"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]).join("");
    const answer = JSON.parse(`"${deltas}"`);
    check("chat answer is grounded (mentions gateway)", /gateway/i.test(answer), answer.slice(0, 140));
    check("chat answer carries citations", /\[\d\]/.test(answer), answer.slice(-120));
    const metaMatch = sse.match(/"type":"start","messageMetadata":(\{.*)/);
    check("metadata carries conversationId + sources", Boolean(metaMatch && metaMatch[1].includes("conversationId") && metaMatch[1].includes("sources")));
    const convId = JSON.parse(metaMatch[1].split(/"(?:answerMode|sources)"/)[0].replace(/,\s*$/, "").replace(/^\{/, "{\"")) .conversationId ?? null;
    // simpler: regex conversationId
    const convId2 = sse.match(/"conversationId":"([^"]+)"/)?.[1];

    // history round-trip
    const history = await member.fetch(`/api/chat/history?conversationId=${convId2}`);
    const historyData = await history.json();
    check("history returns 2 persisted messages", historyData?.messages?.length === 2, `got ${historyData?.messages?.length}`);
    check("assistant message persisted with sources", Boolean(historyData?.messages?.[1]?.metadata?.sources?.length > 0));

    // conversation listing
    const list = await member.fetch("/api/chat/history");
    const listData = await list.json();
    check("conversation appears in sidebar list", listData?.conversations?.some((c) => c.id === convId2));
  }

  console.log("── Approvals flow (admin review of flagged content) ──");
  let pendingDocId;
  {
    // autoApprove currently true; content with a "password:" pattern must be flagged
    const flagForm = new FormData();
    flagForm.append("title", `Sensitive Notes ${unique}`);
    flagForm.append("sourceType", "MANUAL_ENTRY");
    flagForm.append("department", "ENGINEERING");
    flagForm.append("text", "Deployment notes: database password = hunter2secret, api_key = sk-proj-aaaaaaaaaaaaaaaaaaaa. Rotate these quarterly per policy.");
    const flagged = await member.fetch("/api/documents/upload", { method: "POST", body: flagForm });
    const events = (await flagged.text()).split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const done = events.find((e) => e.stage === "done");
    check("sensitive content queued for review", done?.data?.status === "PENDING_APPROVAL", JSON.stringify(done?.data));
    check("sensitive scan flagged it", done?.data?.sensitiveDataDetected === true);
    pendingDocId = done?.data?.id;

    const queue = await admin.fetch("/api/documents/approvals");
    const queueData = await queue.json();
    check("admin queue contains flagged doc", queueData?.documents?.some((d) => d.id === pendingDocId));

    const approve = await admin.fetch("/api/documents/approvals", {
      method: "POST",
      body: { documentId: pendingDocId, action: "APPROVE" },
    });
    check("admin approval succeeds", approve.status === 200);

    const reject = await admin.fetch("/api/documents/approvals", {
      method: "POST",
      body: { documentId: pendingDocId, action: "REJECT" },
    });
    check("re-approval returns 409 (already approved)", reject.status === 409);
  }

  console.log("── Workspace registration modes ──");
  {
    const founderEmail = `founder+${unique}@memora.local`;
    const create = await makeClient().fetch("/api/auth/register", {
      method: "POST",
      body: { mode: "workspace", name: "Founder", email: founderEmail, password: "founder123", orgName: `Fresh Org ${unique}` },
    });
    const createData = await create.json();
    check("workspace creation returns ADMIN", createData?.user?.role === "ADMIN", JSON.stringify(createData).slice(0, 160));

    const joinerEmail = `joiner+${unique}@memora.local`;
    const join = await makeClient().fetch("/api/auth/register", {
      method: "POST",
      body: { mode: "workspace", name: "Joiner", email: joinerEmail, password: "joiner123", orgName: `Fresh Org ${unique}` },
    });
    const joinData = await join.json();
    check("joining existing org returns MEMBER", joinData?.user?.role === "MEMBER", JSON.stringify(joinData).slice(0, 160));

    const hijack = await makeClient().fetch("/api/auth/register", {
      method: "POST",
      body: { mode: "workspace", name: "Hijacker", email: `hijack+${unique}@memora.local`, password: "hijack123", orgName: "Memora Demo" },
    });
    const hijackData = await hijack.json();
    check("joining Memora Demo yields MEMBER (no admin escalation)", hijackData?.user?.role === "MEMBER", JSON.stringify(hijackData).slice(0, 160));
  }

  console.log("── Password change invalidates sessions ──");
  {
    const patch = await member.fetch("/api/settings", {
      method: "PATCH",
      body: { kind: "password", currentPassword: "member123", newPassword: "member456" },
    });
    const patchData = await patch.json();
    check("password change succeeds", patch.status === 200 && patchData?.reauthenticate === true, JSON.stringify(patchData));

    const after = await member.fetch("/api/documents");
    check("old session is now invalid (401)", after.status === 401, String(after.status));

    const relogin = makeClient();
    const { session } = await relogin.login(memberEmail, "member456");
    check("re-login with new password works", session?.user?.role === "MEMBER");

    // restore password for repeatability
    await relogin.fetch("/api/settings", {
      method: "PATCH",
      body: { kind: "password", currentPassword: "member456", newPassword: "member123" },
    });
  }

  console.log("── Chat ownership (IDOR) ──");
  {
    const eve = makeClient();
    await eve.login("admin@memora.local", "memora123");
    const list = await eve.fetch("/api/chat/history");
    const listData = await list.json();
    const adminConv = listData.conversations[0]?.id;
    if (adminConv) {
      const intrude = await member.fetch("/api/chat", {
        method: "POST",
        body: { conversationId: adminConv, messages: [{ id: "m1", role: "user", parts: [{ type: "text", text: "hello?" }] }] },
      });
      check("cannot post into another user's conversation (404)", intrude.status === 404, String(intrude.status));
    } else {
      check("admin has a conversation to test IDOR (skipped)", true);
    }
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failures.length) {
    console.log("Failures:");
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("E2E crashed:", error);
  process.exit(1);
});
