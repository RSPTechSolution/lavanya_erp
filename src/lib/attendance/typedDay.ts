import { prisma } from "@/lib/db";
import { rebuildDays, shiftWindow, DEFAULT_SHIFT } from "@/lib/attendance/rebuild";
import { typedPunchTimes } from "@/lib/attendance/dates";
import { rebuildHrDays } from "@/lib/hr/attendance";

/** A typed day the app refuses (e.g. Out before In on a day shift). The message is meant for the user. */
export class TypedDayError extends Error {}

/**
 * Replace one person's typed (MANUAL) punches for one day with In/Out, then rebuild that day from all punches.
 * Device punches stay. An empty In or Out writes no punch for it. Access and the month lock are the caller's job.
 */
export async function writeTypedDay(input: { side: "ADMIN" | "HR"; employeeId: number; date: string; inT: string; outT: string; userId: number }): Promise<void> {
  const { side, employeeId, date, inT, outT, userId } = input;
  const emp =
    side === "HR"
      ? await prisma.hrEmployee.findUniqueOrThrow({ where: { id: employeeId }, select: { shiftId: true } })
      : await prisma.employee.findUniqueOrThrow({ where: { id: employeeId }, select: { shiftId: true } });
  const shift =
    (emp.shiftId ? await prisma.shift.findUnique({ where: { id: emp.shiftId } }) : null) ??
    (await prisma.shift.findFirst({ where: { name: "General" } })) ??
    DEFAULT_SHIFT;

  const [a, b] = shiftWindow(date, shift);
  const night = shift.end < shift.start;
  if (inT && outT && !night && outT <= inT) throw new TypedDayError("Out time must be after in time.");
  const typed = typedPunchTimes(date, inT, outT, shift);
  const times = [typed.in, typed.out].filter((t): t is Date => t !== null);

  if (side === "HR") {
    await prisma.hrPunch.deleteMany({ where: { hrEmployeeId: employeeId, source: "MANUAL", OR: [{ forDate: date }, { forDate: null, timestamp: { gte: a, lt: b } }] } });
    for (const ts of times) {
      const dupe = await prisma.hrPunch.findUnique({ where: { hrEmployeeId_timestamp: { hrEmployeeId: employeeId, timestamp: ts } } });
      if (!dupe) await prisma.hrPunch.create({ data: { hrEmployeeId: employeeId, timestamp: ts, source: "MANUAL", createdBy: userId, forDate: date } });
    }
    await prisma.hrAttendanceDay.updateMany({ where: { hrEmployeeId: employeeId, date }, data: { manualOverride: false } });
    await rebuildHrDays(employeeId, date, date);
    return;
  }

  // Replace this day's typed punches with what was typed now; device punches stay untouched.
  await prisma.punch.deleteMany({ where: { employeeId, source: "MANUAL", OR: [{ forDate: date }, { forDate: null, timestamp: { gte: a, lt: b } }] } });
  for (const ts of times) {
    const dupe = await prisma.punch.findUnique({ where: { employeeId_timestamp: { employeeId, timestamp: ts } } });
    if (!dupe) await prisma.punch.create({ data: { employeeId, timestamp: ts, source: "MANUAL", createdBy: userId, forDate: date } });
  }
  // Clear any override, then rebuild from punches.
  await prisma.attendanceDay.updateMany({ where: { employeeId, date }, data: { manualOverride: false } });
  await rebuildDays(employeeId, date, date);
}
