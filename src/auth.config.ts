// Shared Auth.js configuration (no Node-only imports — also used by src/proxy.ts).
import type { NextAuthConfig } from "next-auth";

export const PROTECTED_PREFIXES = ["/chat", "/knowledge", "/team", "/analytics", "/settings"];

export const authConfig = {
  pages: {
    signIn: "/login",
    newUser: "/register",
  },
  // Required for self-hosted production deployments (Vercel sets this implicitly).
  // We only trust the host when AUTH_URL pins the expected base URL.
  trustHost: Boolean(process.env.AUTH_URL),
  callbacks: {
    // Optimistic route guard running in the proxy. Real authorization still happens
    // per-request: the JWT callback re-reads role/org from the database and every
    // route handler validates its own access (see src/lib/api.ts).
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user;
      const path = nextUrl.pathname;
      const isProtected = PROTECTED_PREFIXES.some(
        (prefix) => path === prefix || path.startsWith(`${prefix}/`),
      );
      const isAuthPage = path === "/login" || path === "/register";

      if (isProtected) return isLoggedIn;
      if (isAuthPage && isLoggedIn) return Response.redirect(new URL("/chat", nextUrl));
      return true; // public pages: landing, invite acceptance, etc.
    },
  },
  providers: [], // providers are attached in src/auth.ts (Node runtime)
} satisfies NextAuthConfig;
