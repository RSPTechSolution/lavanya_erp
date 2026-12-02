"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getEmployeeForUser } from "@/lib/access";
import { audit } from "@/lib/audit";
import { assertMonthOpen, MonthLockedError } from "@/lib/payroll/lock";
import { rebuildDays, shiftWindow, DEFAULT_SHIFT } from "@/lib/attendance/rebuild";

export type RowState = { error?: string; ok?: boolean } | undefined;
const STATUSES = ["P", "A", "HD", "L", "WO", "H"] as const;

/** Save in/out times (manual punches) and/or a status override for one employee-day. */
export async function saveDay(_: RowState, form: FormData): Promise<RowState> {
  try {
    const user = await requireUser();
    const employeeId = Number(form.get("employeeId"));
    const date = String(form.get("date"));
    const inT = String(form.get("in") ?? "");
    const outT = String(form.get("out") ?? "");
    const status = String(form.get("status") ?? "AUTO");
    const remarks = String(form.get("remarks") ?? "").trim() || null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Bad date" };
    await assertMonthOpen(Number(date.slice(0, 4)), Number(date.slice(5, 7)));
    const emp = await getEmployeeForUser(user, employeeId);
    const shift = (emp.shiftId ? await prisma.shift.findUnique({ where: { id: emp.shiftId } }) : null) ?? (await prisma.shift.findFirst({ where: { name: "General" } })) ?? DEFAULT_SHIFT;

    // Replace this day's manual punches with what was typed; device punches stay untouched.
    const [a, b] = shiftWindow(date, shift);
    await prisma.punch.deleteMany({ where: { employeeId, source: "MANUAL", timestamp: { gte: a, lt: b } } });
    const night = shift.end < shift.start;
    const toTs = (hhmm: string, isOut: boolean) => {
      const base = new Date(`${date}T${hhmm}:00`);
      if (night && isOut && hhmm < shift.start) base.setDate(base.getDate() + 1);
      return base;
    };
    for (const [v, isOut] of [[inT, false], [outT, true]] as const) {
      if (!/^\d{2}:\d{2}$/.test(v)) continue;
      const ts = toTs(v, isOut);
      const dupe = await prisma.punch.findUnique({ where: { employeeId_timestamp: { employeeId, timestamp: ts } } });
      if (!dupe) await prisma.punch.create({ data: { employeeId, timestamp: ts, source: "MANUAL", createdBy: user.id } });
    }
    if (inT && outT && !night && outT <= inT) return { error: "Out time must be after in time." };

    // Clear any override, rebuild from punches, then apply a chosen status on top.
    await prisma.attendanceDay.updateMany({ where: { employeeId, date }, data: { manualOverride: false } });
    await rebuildDays(employeeId, date, date);
    if ((STATUSES as readonly string[]).includes(status)) {
      await prisma.attendanceDay.upsert({
        where: { employeeId_date: { employeeId, date } },
        create: { employeeId, date, status: status as (typeof STATUSES)[number], manualOverride: true, remarks, editedBy: user.id },
        update: { status: status as (typeof STATUSES)[number], manualOverride: true, remarks, editedBy: user.id },
      });
    } else if (remarks) {
      await prisma.attendanceDay.updateMany({ where: { employeeId, date }, data: { remarks, editedBy: user.id } });
    }
    await audit(user.id, "AttendanceDay", employeeId, "UPDATE", { date, in: inT, out: outT, status, remarks });
    revalidatePath("/attendance");
    return { ok: true };
  } catch (e) {
    if (e instanceof MonthLockedError) return { error: e.message };
    throw e;
  }
}
