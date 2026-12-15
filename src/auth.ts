// Auth.js (NextAuth v5) — credentials provider + live session verification.
//
// The jwt callback runs on EVERY request: after sign-in it stores the user's claims,
// and on subsequent calls it re-reads role/department/orgId/sessionVersion from the
// database. Returning null invalidates the session immediately — used for password
// changes (sessionVersion bump) and workspace removal (org detached), so stale
// sessions can never act on old privileges.
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { authConfig } from "./auth.config";
import prisma from "./lib/prisma";
import bcrypt from "bcryptjs";
import { z } from "zod";
import type { Role, Department } from "./generated/prisma/enums";

interface AuthUserClaims {
  role: Role;
  department: Department;
  orgId: string | null;
  sessionVersion: number;
  roleApproved: boolean;
  requestedRole: Role | null;
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  session: { strategy: "jwt" },
  providers: [
    Credentials({
      credentials: {
        email: {},
        password: {},
      },
      async authorize(credentials) {
        const parsed = z
          .object({ email: z.string().email(), password: z.string().min(6) })
          .safeParse(credentials);

        if (!parsed.success) return null;
        const { email, password } = parsed.data;

        const user = await prisma.user.findUnique({
          where: { email },
          select: {
            id: true,
            name: true,
            email: true,
            passwordHash: true,
            role: true,
            department: true,
            orgId: true,
            sessionVersion: true,
            roleApproved: true,
            requestedRole: true,
          },
        });

        // Invited members must activate their account before signing in.
        if (!user?.passwordHash) return null;

        const passwordsMatch = await bcrypt.compare(password, user.passwordHash);
        if (!passwordsMatch) return null;
        if (!user.roleApproved) return null;

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          department: user.department,
          orgId: user.orgId,
          sessionVersion: user.sessionVersion,
          roleApproved: user.roleApproved,
          requestedRole: user.requestedRole,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        // Sign-in: embed the fresh claims.
        const claims = user as unknown as AuthUserClaims;
        token.id = user.id;
        token.role = claims.role;
        token.department = claims.department;
        token.orgId = claims.orgId ?? null;
        token.sessionVersion = claims.sessionVersion ?? 0;
        token.roleApproved = claims.roleApproved ?? true;
        token.requestedRole = claims.requestedRole ?? null;
        return token;
      }

      // Every subsequent request: verify against the database.
      const userId = token.id;
      if (typeof userId !== "string" || !userId) return null;

      const dbUser = await prisma.user.findUnique({
        where: { id: userId },
        select: { 
          role: true, 
          department: true, 
          orgId: true, 
          sessionVersion: true,
          roleApproved: true,
          requestedRole: true,
        },
      });

      if (!dbUser || !dbUser.roleApproved || dbUser.sessionVersion !== token.sessionVersion) return null; // invalidate

      token.role = dbUser.role;
      token.department = dbUser.department;
      token.orgId = dbUser.orgId;
      token.roleApproved = dbUser.roleApproved;
      token.requestedRole = dbUser.requestedRole;
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = typeof token.id === "string" ? token.id : "";
        session.user.role = token.role as Role;
        session.user.department = token.department as Department;
        session.user.orgId = (token.orgId as string | null) ?? null;
        const sessionUser = session.user as unknown as AuthUserClaims;
        sessionUser.roleApproved = Boolean(token.roleApproved);
        sessionUser.requestedRole = (token.requestedRole as Role | null) ?? null;
      }
      return session;
    },
    ...authConfig.callbacks,
  },
});
