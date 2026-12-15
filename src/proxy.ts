// Next.js 16 proxy (formerly middleware) — optimistic auth guard.
// The `middleware` filename convention is deprecated in Next 16; this is the renamed
// equivalent running on the Node.js runtime. See:
//   node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md
import NextAuth from "next-auth";
import { authConfig } from "./auth.config";

export default NextAuth(authConfig).auth;

export const config = {
  // Run on all app pages; static assets, API routes and metadata files are excluded
  // (API routes perform their own session + role checks in src/lib/api.ts).
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)"],
};
