async function makeClient() {
  const jar = new Map();
  return {
    jar,
    async fetch(path, { method = "GET", body, headers = {} } = {}) {
      const cookieHeader = [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
      const res = await fetch(`http://localhost:3000${path}`, {
        method,
        redirect: "manual",
        headers: {
          ...(body && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
          ...headers,
        },
        body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
      });
      const setCookies = res.headers.getSetCookie?.() ?? [];
      console.log(`  ${method} ${path} -> ${res.status}, setCookies: ${setCookies.length}`);
      for (const raw of setCookies) {
        const [pair] = raw.split(";");
        const eq = pair.indexOf("=");
        jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
      }
      return res;
    },
  };
}
const c = await makeClient();
const csrf = await c.fetch("/api/auth/csrf");
const { csrfToken } = await csrf.json();
console.log("jar after csrf:", [...c.jar.keys()]);
const res = await c.fetch("/api/auth/callback/credentials", {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ csrfToken, email: "admin@memora.local", password: "memora123", redirect: "false", json: "true" }).toString(),
});
console.log("jar after callback:", [...c.jar.keys()]);
const session = await c.fetch("/api/auth/session");
console.log("session:", await session.text());
