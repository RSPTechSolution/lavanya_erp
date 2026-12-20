"use server";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { getSession } from "@/lib/session";
import { getT } from "@/i18n/server";

export async function login(_: { error?: string } | undefined, form: FormData): Promise<{ error?: string }> {
  const username = String(form.get("username") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const user = await prisma.user.findUnique({ where: { username } });
  if (!user || !user.active || !(await verifyPassword(password, user.passwordHash))) {
    return { error: (await getT()).t("auth.wrongLogin") };
  }
  const s = await getSession();
  s.userId = user.id;
  await s.save();
  redirect(user.mustChangePassword ? "/change-password" : "/");
}

export async function logout() {
  const s = await getSession();
  s.destroy();
  redirect("/login");
}
