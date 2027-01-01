"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { audit } from "@/lib/audit";
import { getT } from "@/i18n/server";
import { saveLeaveType, deleteLeaveType } from "@/lib/leave/types";
import { prisma } from "@/lib/db";

export type LeaveFormState = { error?: string; ok?: string } | undefined;

const num = (v: FormDataEntryValue | null) => (String(v ?? "").trim() === "" ? NaN : Number(v));

/** Add or edit a leave type. Admin only: HR reads the list. */
export async function saveLeaveTypeAction(_: LeaveFormState, form: FormData): Promise<LeaveFormState> {
  const user = await requireUser();
  const { t } = await getT();
  if (user.role !== "ADMIN") return { error: t("leave.adminOnly") };
  const id = Number(form.get("id")) || undefined;
  const input = {
    id, code: String(form.get("code") ?? ""), nameEn: String(form.get("nameEn") ?? ""),
    nameHi: String(form.get("nameHi") ?? ""), namePa: String(form.get("namePa") ?? ""),
    quota: num(form.get("quota")), carryMax: num(form.get("carryMax")),
  };
  const before = id ? await prisma.leaveType.findUnique({ where: { id } }) : null;
  const r = await saveLeaveType(input);
  if (!r.ok) return { error: t(`leave.err.${r.error}`) };
  await audit(user.id, "LeaveType", r.id, id ? "UPDATE" : "CREATE", { before, after: { ...input, code: input.code.trim().toUpperCase() } });
  revalidatePath("/leave");
  revalidatePath("/attendance");
  return { ok: t("leave.saved") };
}

/** Delete a leave type. Its days stay paid Leave without a type. Admin only. */
export async function deleteLeaveTypeAction(form: FormData): Promise<void> {
  const user = await requireUser();
  if (user.role !== "ADMIN") throw new Error((await getT()).t("leave.adminOnly"));
  const id = Number(form.get("id"));
  const type = Number.isInteger(id) ? await prisma.leaveType.findUnique({ where: { id } }) : null;
  if (!type) redirect("/leave");
  const { days } = await deleteLeaveType(type.id);
  await audit(user.id, "LeaveType", type.id, "DELETE", { code: type.code, nameEn: type.nameEn, quota: type.quota, carryMax: type.carryMax, days });
  revalidatePath("/leave");
  revalidatePath("/attendance");
  redirect(`/leave?deleted=${encodeURIComponent(type.code)}&days=${days}`);
}
