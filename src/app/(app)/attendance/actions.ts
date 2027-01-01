"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getEmployeeForUser, getHrEmployeeForUser } from "@/lib/access";
import { audit } from "@/lib/audit";
import { assertMonthOpen, MonthLockedError } from "@/lib/payroll/lock";
import { writeTypedDay, TypedDayError } from "@/lib/attendance/typedDay";
import { getT } from "@/i18n/server";
import { markLeaveDay, markLeaveRange } from "@/lib/leave/mark";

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
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: (await getT()).t("att.badDate") };
    const isHr = user.role === "HR";
    await assertMonthOpen(Number(date.slice(0, 4)), Number(date.slice(5, 7)), isHr ? "HR" : "ADMIN");
    const emp = isHr ? await getHrEmployeeForUser(user, employeeId) : await getEmployeeForUser(user, employeeId);
    await writeTypedDay({ side: isHr ? "HR" : "ADMIN", employeeId: emp.id, date, inT, outT, userId: user.id });

    // A leave type: "L:<id>" for a whole day, "HD:<id>" for a half day whose other half is leave.
    const leave = /^(L|HD):(\d+)$/.exec(status);
    if (leave) {
      const r = await markLeaveDay({ side: isHr ? "HR" : "ADMIN", personId: emp.id, date, status: leave[1] as "L" | "HD", leaveTypeId: Number(leave[2]), userId: user.id, remarks });
      if (!r.ok) return { error: (await getT()).t("leave.noBalance", { code: r.code, left: r.left }) };
      await audit(user.id, isHr ? "HrAttendanceDay" : "AttendanceDay", emp.id, "UPDATE", { date, in: inT, out: outT, status, remarks });
      revalidatePath("/attendance");
      return { ok: true };
    }

    if (isHr) {
      if ((STATUSES as readonly string[]).includes(status)) {
        await prisma.hrAttendanceDay.upsert({
          where: { hrEmployeeId_date: { hrEmployeeId: employeeId, date } },
          create: { hrEmployeeId: employeeId, date, status: status as (typeof STATUSES)[number], leaveTypeId: null, manualOverride: true, remarks, editedBy: user.id },
          update: { status: status as (typeof STATUSES)[number], leaveTypeId: null, manualOverride: true, remarks, editedBy: user.id },
        });
      } else if (remarks) {
        await prisma.hrAttendanceDay.updateMany({ where: { hrEmployeeId: employeeId, date }, data: { remarks, editedBy: user.id } });
      }
      await audit(user.id, "HrAttendanceDay", employeeId, "UPDATE", { date, in: inT, out: outT, status, remarks });
      revalidatePath("/attendance");
      return { ok: true };
    }

    // ADMIN path: apply a chosen status on top of the rebuilt day.
    if ((STATUSES as readonly string[]).includes(status)) {
      await prisma.attendanceDay.upsert({
        where: { employeeId_date: { employeeId, date } },
        create: { employeeId, date, status: status as (typeof STATUSES)[number], leaveTypeId: null, manualOverride: true, remarks, editedBy: user.id },
        update: { status: status as (typeof STATUSES)[number], leaveTypeId: null, manualOverride: true, remarks, editedBy: user.id },
      });
    } else if (remarks) {
      await prisma.attendanceDay.updateMany({ where: { employeeId, date }, data: { remarks, editedBy: user.id } });
    }
    await audit(user.id, "AttendanceDay", employeeId, "UPDATE", { date, in: inT, out: outT, status, remarks });
    revalidatePath("/attendance");
    return { ok: true };
  } catch (e) {
    if (e instanceof MonthLockedError || e instanceof TypedDayError) return { error: e.message };
    throw e;
  }
}

export type RangeState = { error?: string; done?: string } | undefined;

/** "Leave lagao": one leave type over a range of dates for one employee. */
export async function markLeaveRangeAction(_: RangeState, form: FormData): Promise<RangeState> {
  const user = await requireUser();
  const { t } = await getT();
  const isHr = user.role === "HR";
  const employeeId = Number(form.get("employeeId"));
  const leaveTypeId = Number(form.get("leaveTypeId"));
  const from = String(form.get("from") ?? ""), to = String(form.get("to") ?? "");
  const remarks = String(form.get("remarks") ?? "").trim() || null;
  const type = Number.isInteger(leaveTypeId) && leaveTypeId > 0 ? await prisma.leaveType.findUnique({ where: { id: leaveTypeId } }) : null;
  if (!type) return { error: t("leave.badType") };
  const emp = isHr ? await getHrEmployeeForUser(user, employeeId) : await getEmployeeForUser(user, employeeId);
  const r = await markLeaveRange({ side: isHr ? "HR" : "ADMIN", personId: emp.id, leaveTypeId, from, to, userId: user.id, remarks });
  if (!r.ok) return { error: r.reason === "locked" ? t("leave.rangeLocked", { month: r.month }) : t("leave.badRange") };
  await audit(user.id, isHr ? "HrAttendanceDay" : "AttendanceDay", emp.id, "UPDATE", { leaveType: type.code, from, to, leave: r.leave, absent: r.absent });
  revalidatePath("/attendance");
  revalidatePath(`/employees/${emp.id}`);
  if (!r.leave.length && !r.absent.length) return { done: t("leave.rangeNone") };
  return { done: [r.leave.length ? t("leave.rangeDone", { n: r.leave.length, code: type.code }) : "", r.absent.length ? t("leave.rangeAbsent", { n: r.absent.length, code: type.code }) : ""].filter(Boolean).join(" ") };
}
