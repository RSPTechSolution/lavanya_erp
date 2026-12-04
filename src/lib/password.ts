import bcrypt from "bcryptjs";
import { prisma } from "./db";

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

/** Checks and saves a user's own new password. Returns the problem to show, or null when saved. */
export async function changeOwnPassword(userId: number, current: string, next: string, confirm: string): Promise<string | null> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await verifyPassword(current, user.passwordHash))) return "Current password is wrong.";
  if (next.length < 8) return "New password needs at least 8 characters.";
  if (next !== confirm) return "The two new passwords don't match.";
  if (next === current) return "Choose a password different from the current one.";
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(next), mustChangePassword: false } });
  return null;
}
