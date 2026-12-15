const res = await fetch("http://localhost:3000/api/auth/csrf", { redirect: "manual" });
const raw = res.headers.getSetCookie();
console.log("RAW set-cookie:", JSON.stringify(raw));
const json = await res.json();
console.log("csrf json:", json.csrfToken.slice(0, 12), "...");
const cookie = raw.map((c) => c.split(";")[0]).join("; ");
console.log("sending Cookie:", cookie.slice(0, 120));
const post = await fetch("http://localhost:3000/api/auth/callback/credentials", {
  method: "POST",
  redirect: "manual",
  headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie },
  body: new URLSearchParams({ csrfToken: json.csrfToken, email: "admin@memora.local", password: "memora123", redirect: "false", json: "true" }).toString(),
});
console.log("POST status:", post.status, "location:", post.headers.get("location"), "set-cookie count:", post.headers.getSetCookie().length);
