"use server";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { getSessionUser } from "@/lib/session";

export async function changePassword(_: { error?: string } | undefined, form: FormData): Promise<{ error?: string }> {
  const me = await getSessionUser();
  if (!me) redirect("/login");
  const current = String(form.get("current") ?? "");
  const next = String(form.get("next") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  const user = await prisma.user.findUniqueOrThrow({ where: { id: me.id } });
  if (!(await verifyPassword(current, user.passwordHash))) return { error: "Current password is wrong." };
  if (next.length < 8) return { error: "New password needs at least 8 characters." };
  if (next !== confirm) return { error: "The two new passwords don't match." };
  if (next === current) return { error: "Choose a password different from the current one." };
  await prisma.user.update({ where: { id: me.id }, data: { passwordHash: await hashPassword(next), mustChangePassword: false } });
  redirect("/");
}
