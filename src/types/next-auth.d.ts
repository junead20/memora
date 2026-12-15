// Auth.js session type augmentation — MEMORA roles travel inside the JWT session.
import type { DefaultSession } from "next-auth";
import type { Role, Department } from "../generated/prisma/enums";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: Role;
      department: Department;
      orgId: string | null;
    } & DefaultSession["user"];
  }

  interface User {
    id?: string;
    role?: Role;
    department?: Department;
    orgId?: string | null;
    sessionVersion?: number;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: Role;
    department?: Department;
    orgId?: string | null;
    sessionVersion?: number;
  }
}
