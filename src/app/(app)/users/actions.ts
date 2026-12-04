"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { requireAdmin } from "@/lib/session";
import { audit } from "@/lib/audit";
import { updateProfile } from "@/lib/profile";
import type { ProfileState } from "@/components/ProfileForm";

export async function createUser(_: { error?: string; ok?: string } | undefined, form: FormData) {
  const me = await requireAdmin();
  const name = String(form.get("name") ?? "").trim();
  const username = String(form.get("username") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const role = form.get("role") === "ADMIN" ? "ADMIN" : "HR";
  if (!name || !username) return { error: "Name and username are required." };
  if (!/^[a-z0-9._-]{3,}$/.test(username)) return { error: "Username: at least 3 letters or numbers, no spaces." };
  if (password.length < 8) return { error: "Starting password needs at least 8 characters." };
  if (await prisma.user.findUnique({ where: { username } })) return { error: `Username "${username}" is already taken.` };
  const u = await prisma.user.create({ data: { name, username, role, passwordHash: await hashPassword(password), mustChangePassword: true } });
  await audit(me.id, "User", u.id, "CREATE", { name, username, role });
  revalidatePath("/users");
  return { ok: `${name} can now sign in as ${username}. They will set their own password on first sign-in.` };
}

export async function toggleUser(form: FormData) {
  const me = await requireAdmin();
  const id = Number(form.get("id"));
  if (id === me.id) return;
  const u = await prisma.user.findUniqueOrThrow({ where: { id } });
  await prisma.user.update({ where: { id }, data: { active: !u.active } });
  await audit(me.id, "User", id, "UPDATE", { active: !u.active });
  revalidatePath("/users");
}

export async function resetPassword(form: FormData) {
  const me = await requireAdmin();
  const id = Number(form.get("id"));
  const password = String(form.get("password") ?? "");
  if (password.length < 8) return;
  await prisma.user.update({ where: { id }, data: { passwordHash: await hashPassword(password), mustChangePassword: true } });
  await audit(me.id, "User", id, "UPDATE", { passwordReset: true });
  revalidatePath("/users");
}

/** Admin edits another user's details, photo and role. An admin cannot change their own role. */
export async function saveUserProfile(_: ProfileState, form: FormData): Promise<ProfileState> {
  const me = await requireAdmin();
  const id = Number(form.get("id"));
  const s = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : undefined);
  const r = await updateProfile(me.id, id, { name: s("name"), email: s("email"), mobile: s("mobile"), designation: s("designation"), photo: s("photo"), removePhoto: s("removePhoto") });
  if (!r.ok) return { error: r.error, fieldErrors: r.fieldErrors };
  const role = form.get("role");
  if (id !== me.id && (role === "ADMIN" || role === "HR")) {
    const before = await prisma.user.findUniqueOrThrow({ where: { id }, select: { role: true } });
    if (before.role !== role) {
      await prisma.user.update({ where: { id }, data: { role } });
      await audit(me.id, "User", id, "UPDATE", { role: { from: before.role, to: role } });
    }
  }
  revalidatePath("/users");
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}
