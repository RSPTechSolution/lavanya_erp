"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getEmployeeForUser, getHrEmployeeForUser } from "@/lib/access";
import { audit } from "@/lib/audit";
import { assertMonthOpen, MonthLockedError } from "@/lib/payroll/lock";
import { writeTypedDay, TypedDayError } from "@/lib/attendance/typedDay";
import { getT } from "@/i18n/server";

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

    if (isHr) {
      if ((STATUSES as readonly string[]).includes(status)) {
        await prisma.hrAttendanceDay.upsert({
          where: { hrEmployeeId_date: { hrEmployeeId: employeeId, date } },
          create: { hrEmployeeId: employeeId, date, status: status as (typeof STATUSES)[number], manualOverride: true, remarks, editedBy: user.id },
          update: { status: status as (typeof STATUSES)[number], manualOverride: true, remarks, editedBy: user.id },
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
    if (e instanceof MonthLockedError || e instanceof TypedDayError) return { error: e.message };
    throw e;
  }
}
