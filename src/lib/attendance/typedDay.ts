import { prisma } from "@/lib/db";
import { addDays, rebuildDays, shiftWindow, DEFAULT_SHIFT } from "@/lib/attendance/rebuild";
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

/**
 * Many typed days of one person at once, as writeTypedDay writes one: the days' typed punches are replaced together,
 * then those days are rebuilt. The caller has checked access, the month lock and that Out is after In.
 */
export async function writeTypedDays(input: { side: "ADMIN" | "HR"; employeeId: number; shift: { start: string; end: string }; days: { date: string; inT: string; outT: string }[]; userId: number }): Promise<void> {
  const { side, employeeId, userId } = input;
  const days = [...input.days].sort((x, y) => (x.date < y.date ? -1 : 1));
  if (!days.length) return;
  const shift = { ...DEFAULT_SHIFT, ...input.shift };
  const dates = days.map((d) => d.date);
  const mine = { source: "MANUAL" as const, OR: [{ forDate: { in: dates } }, ...dates.map((d) => { const [a, b] = shiftWindow(d, shift); return { forDate: null, timestamp: { gte: a, lt: b } }; })] };
  const want = days.flatMap((d) => { const p = typedPunchTimes(d.date, d.inT, d.outT, shift); return [p.in, p.out].filter((x): x is Date => x !== null).map((timestamp) => ({ timestamp, source: "MANUAL" as const, createdBy: userId, forDate: d.date })); });
  // A machine punch at the very same moment stays as it is.
  const fresh = <T extends { timestamp: Date }>(taken: { timestamp: Date }[], rows: T[]) => { const at = new Set(taken.map((p) => p.timestamp.getTime())); return rows.filter((r) => !at.has(r.timestamp.getTime()) && at.add(r.timestamp.getTime())); };
  const same = { in: want.map((w) => w.timestamp) };

  if (side === "HR") {
    await prisma.$transaction(async (tx) => {
      await tx.hrPunch.deleteMany({ where: { hrEmployeeId: employeeId, ...mine } });
      const taken = await tx.hrPunch.findMany({ where: { hrEmployeeId: employeeId, timestamp: same } });
      await tx.hrPunch.createMany({ data: fresh(taken, want).map((w) => ({ hrEmployeeId: employeeId, ...w })) });
      await tx.hrAttendanceDay.updateMany({ where: { hrEmployeeId: employeeId, date: { in: dates } }, data: { manualOverride: false } });
    });
  } else {
    await prisma.$transaction(async (tx) => {
      await tx.punch.deleteMany({ where: { employeeId, ...mine } });
      const taken = await tx.punch.findMany({ where: { employeeId, timestamp: same } });
      await tx.punch.createMany({ data: fresh(taken, want).map((w) => ({ employeeId, ...w })) });
      await tx.attendanceDay.updateMany({ where: { employeeId, date: { in: dates } }, data: { manualOverride: false } });
    });
  }
  // Rebuild runs of neighbouring days, so days that were not typed are left alone.
  for (let i = 0; i < dates.length; ) {
    let j = i;
    while (j + 1 < dates.length && dates[j + 1] === addDays(dates[j], 1)) j++;
    await (side === "HR" ? rebuildHrDays : rebuildDays)(employeeId, dates[i], dates[j]);
    i = j + 1;
  }
}
