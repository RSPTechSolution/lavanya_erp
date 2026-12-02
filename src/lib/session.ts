import { getIronSession, type SessionOptions } from "iron-session";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "./db";

export type SessionUser = { id: number; name: string; role: "ADMIN" | "HR"; mustChangePassword?: boolean };
type SessionData = { userId?: number };

const DEV_SECRET = "dev-secret-dev-secret-dev-secret-0000";

/** In production a missing, short or placeholder secret would let anyone forge a login, so refuse to run. */
export function getSessionSecret(): string {
  const s = process.env.SESSION_SECRET ?? "";
  if (process.env.NODE_ENV === "production" && (s.length < 32 || s === DEV_SECRET || s.includes("random characters"))) {
    throw new Error("SESSION_SECRET in .env must be at least 32 random characters. See README, Install.");
  }
  return s || DEV_SECRET;
}

export const sessionOptions: SessionOptions = {
  get password() { return getSessionSecret(); },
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
