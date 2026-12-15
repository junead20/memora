const jar = new Map();
async function call(path, { method = "GET", body, headers = {} } = {}) {
  const cookieHeader = [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  const outHeaders = {
    ...(body && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
    ...(cookieHeader ? { Cookie: cookieHeader } : {}),
    ...headers,
  };
  const res = await fetch(`http://localhost:3000${path}`, { method, redirect: "manual", headers: outHeaders, body });
  const setCookies = res.headers.getSetCookie?.() ?? [];
  for (const raw of setCookies) { const [pair] = raw.split(";"); const eq = pair.indexOf("="); jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim()); }
  console.log(`${method} ${path} -> ${res.status} set=${setCookies.length} sentCookie=${cookieHeader.length > 0} keys=[${Object.keys(outHeaders).join(",")}] bodyType=${typeof body}`);
  return res;
}
const csrf = await (await call("/api/auth/csrf")).json();
const form = new URLSearchParams({ csrfToken: csrf.csrfToken, email: "admin@memora.local", password: "memora123", redirect: "false", json: "true" });
const r = await call("/api/auth/callback/credentials", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString() });
console.log("jar keys:", [...jar.keys()]);
console.log("body sent:", form.toString().slice(0, 80));
