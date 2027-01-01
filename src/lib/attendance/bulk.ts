import { prisma } from "@/lib/db";
import { isMonthLocked } from "@/lib/payroll/lock";
import { markLeaveDay } from "@/lib/leave/mark";
import { rebuildDays } from "@/lib/attendance/rebuild";
import { rebuildHrDays } from "@/lib/hr/attendance";

type Side = "ADMIN" | "HR";
export type BulkStatus = "P" | "HD" | "A" | "WO" | "H" | "L";

/** A day set by hand from the bulk bar shows no times: the chosen status is what counts. */
const CLEARED = { inTime: null, outTime: null, workedMinutes: 0, lateMinutes: 0, otMinutes: 0 };

const lockedOn = (side: Side, date: string) => isMonthLocked(Number(date.slice(0, 4)), Number(date.slice(5, 7)), side);

async function writeDay(side: Side, id: number, date: string, data: { status: BulkStatus; leaveTypeId: number | null; editedBy: number }) {
  const row = { ...data, ...CLEARED, manualOverride: true };
  if (side === "ADMIN") await prisma.attendanceDay.upsert({ where: { employeeId_date: { employeeId: id, date } }, create: { employeeId: id, date, ...row }, update: row });
  else await prisma.hrAttendanceDay.upsert({ where: { hrEmployeeId_date: { hrEmployeeId: id, date } }, create: { hrEmployeeId: id, date, ...row }, update: row });
}

/**
 * Set one status (or a leave type) on one day for many people, even where they punched. The day's times are cleared;
 * machine punches stay, so From punches brings them back. Leave with no balance left becomes Absent.
 * In a locked month nothing is written. Access is the caller's job.
 */
export async function bulkMarkDay(o: { side: Side; ids: number[]; date: string; status: BulkStatus; leaveTypeId: number | null; userId: number }):
  Promise<{ ok: true; done: number; absent: number } | { ok: false; reason: "locked" }> {
  if (await lockedOn(o.side, o.date)) return { ok: false, reason: "locked" };
  let absent = 0;
  for (const id of o.ids) {
    if ((o.status === "L" || o.status === "HD") && o.leaveTypeId != null) {
      const r = await markLeaveDay({ side: o.side, personId: id, date: o.date, status: o.status, leaveTypeId: o.leaveTypeId, userId: o.userId, remarks: null });
      if (r.ok) await writeDay(o.side, id, o.date, { status: o.status, leaveTypeId: o.leaveTypeId, editedBy: o.userId });
      else { absent++; await writeDay(o.side, id, o.date, { status: "A", leaveTypeId: null, editedBy: o.userId }); }
      continue;
    }
    await writeDay(o.side, id, o.date, { status: o.status, leaveTypeId: null, editedBy: o.userId });
  }
  return { ok: true, done: o.ids.length, absent };
}

/** Undo a hand-set day for many people: the day is worked out again from the punches still stored. */
export async function bulkFromPunches(o: { side: Side; ids: number[]; date: string }): Promise<{ ok: true; done: number } | { ok: false; reason: "locked" }> {
  if (await lockedOn(o.side, o.date)) return { ok: false, reason: "locked" };
  for (const id of o.ids) {
    if (o.side === "ADMIN") {
      await prisma.attendanceDay.updateMany({ where: { employeeId: id, date: o.date }, data: { manualOverride: false } });
      await rebuildDays(id, o.date, o.date);
    } else {
      await prisma.hrAttendanceDay.updateMany({ where: { hrEmployeeId: id, date: o.date }, data: { manualOverride: false } });
      await rebuildHrDays(id, o.date, o.date);
    }
  }
  return { ok: true, done: o.ids.length };
}
