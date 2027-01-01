import { prisma } from "@/lib/db";
import type { Lang } from "@/i18n/langs";

export type LeaveTypeRow = { id: number; code: string; nameEn: string; nameHi: string | null; namePa: string | null; quota: number; carryMax: number; sort: number };
export type LeaveTypeInput = { id?: number; code: string; nameEn: string; nameHi?: string; namePa?: string; quota: number; carryMax: number };
export type SaveLeaveTypeResult = { ok: true; id: number } | { ok: false; error: "badCode" | "reservedCode" | "codeTaken" | "badNumber" | "noName" };

/** Codes the day grid already uses; a leave type may not take one. */
const RESERVED = new Set(["P", "A", "HD", "L", "WO", "H", "MP", "HLD", "OFF"]);

export function listLeaveTypes(): Promise<LeaveTypeRow[]> {
  return prisma.leaveType.findMany({ orderBy: [{ sort: "asc" }, { code: "asc" }] });
}

/** The name in the chosen language; English when that language has none. */
export function leaveName(t: Pick<LeaveTypeRow, "nameEn" | "nameHi" | "namePa">, lang: Lang): string {
  return (lang === "hi" ? t.nameHi : lang === "pa" ? t.namePa : null)?.trim() || t.nameEn;
}

export async function saveLeaveType(input: LeaveTypeInput): Promise<SaveLeaveTypeResult> {
  const code = input.code.trim().toUpperCase();
  if (!/^[A-Z]{1,4}$/.test(code)) return { ok: false, error: "badCode" };
  if (RESERVED.has(code)) return { ok: false, error: "reservedCode" };
  const nameEn = input.nameEn.trim();
  if (!nameEn) return { ok: false, error: "noName" };
  const whole = (n: number) => Number.isInteger(n) && n >= 0 && n <= 366;
  if (!whole(input.quota) || !whole(input.carryMax)) return { ok: false, error: "badNumber" };
  const taken = await prisma.leaveType.findUnique({ where: { code } });
  if (taken && taken.id !== input.id) return { ok: false, error: "codeTaken" };
  const data = { code, nameEn, nameHi: input.nameHi?.trim() || null, namePa: input.namePa?.trim() || null, quota: input.quota, carryMax: input.carryMax };
  if (input.id) {
    await prisma.leaveType.update({ where: { id: input.id }, data });
    return { ok: true, id: input.id };
  }
  const last = await prisma.leaveType.aggregate({ _max: { sort: true } });
  const made = await prisma.leaveType.create({ data: { ...data, sort: (last._max.sort ?? 0) + 1 } });
  return { ok: true, id: made.id };
}

/** Days on either side that carry this leave type. */
export async function leaveTypeUsage(id: number): Promise<number> {
  const [a, h] = await Promise.all([prisma.attendanceDay.count({ where: { leaveTypeId: id } }), prisma.hrAttendanceDay.count({ where: { leaveTypeId: id } })]);
  return a + h;
}

/** Delete a type. Its days stay paid Leave, without a type; its balance adjustments go with it. */
export async function deleteLeaveType(id: number): Promise<{ days: number }> {
  return prisma.$transaction(async (tx) => {
    const [a, h] = await Promise.all([tx.attendanceDay.count({ where: { leaveTypeId: id } }), tx.hrAttendanceDay.count({ where: { leaveTypeId: id } })]);
    // Cleared here too, so the result never depends on the database enforcing the foreign keys.
    await tx.attendanceDay.updateMany({ where: { leaveTypeId: id }, data: { leaveTypeId: null } });
    await tx.hrAttendanceDay.updateMany({ where: { leaveTypeId: id }, data: { leaveTypeId: null } });
    await tx.leaveAdjustment.deleteMany({ where: { leaveTypeId: id } });
    await tx.leaveType.delete({ where: { id } });
    return { days: a + h };
  });
}
