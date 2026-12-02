import { getIronSession, type SessionOptions } from "iron-session";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "./db";

export type SessionUser = { id: number; name: string; role: "ADMIN" | "HR"; mustChangePassword?: boolean };
type SessionData = { userId?: number };

export const sessionOptions: SessionOptions = {
  password: process.env.SESSION_SECRET ?? "dev-secret-dev-secret-dev-secret-0000",
  cookieName: "lavanya_session",
  // The office LAN is plain http, so the cookie is Secure only when COOKIE_SECURE=true (behind HTTPS).
  cookieOptions: { secure: process.env.COOKIE_SECURE === "true", httpOnly: true, sameSite: "lax" },
};

export async function getSession() {
  return getIronSession<SessionData>(await cookies(), sessionOptions);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const s = await getSession();
  if (!s.userId) return null;
  const u = await prisma.user.findUnique({ where: { id: s.userId } });
  if (!u || !u.active) return null;
  return { id: u.id, name: u.name, role: u.role, mustChangePassword: u.mustChangePassword };
}

export async function requireUser(): Promise<SessionUser> {
  const u = await getSessionUser();
  if (!u) redirect("/login");
  return u;
}

export class ForbiddenError extends Error {
  constructor() {
    super("Only an admin can do this.");
  }
}

export async function requireAdmin(): Promise<SessionUser> {
  const u = await requireUser();
  if (u.role !== "ADMIN") throw new ForbiddenError();
  return u;
}
