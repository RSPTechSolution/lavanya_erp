import { prisma } from "@/lib/db";
import { getSettingsMap } from "@/lib/settings";
import { isMonthLocked } from "@/lib/payroll/lock";
import { deriveDay, type ShiftRule } from "./derive";

export const DEFAULT_SHIFT: ShiftRule = { start: "09:00", end: "17:00", fullDayHours: 8, halfDayHours: 4, graceMinutes: 15, otAllowed: false, otAfterHours: 8 };

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Punches that belong to a shift day. Night shifts (end before start) take punches from noon to next noon. */
export function shiftWindow(date: string, shift: ShiftRule): [Date, Date] {
  const night = shift.end < shift.start;
  return night
    ? [new Date(`${date}T12:00:00`), new Date(`${addDays(date, 1)}T12:00:00`)]
    : [new Date(`${date}T00:00:00`), new Date(`${addDays(date, 1)}T00:00:00`)];
}

/** Recompute AttendanceDay rows from punches for one employee, inclusive range. Skips manual overrides and locked months. */
export async function rebuildDays(employeeId: number, from: string, to: string): Promise<void> {
  const emp = await prisma.employee.findUniqueOrThrow({ where: { id: employeeId }, include: { shift: true } });
  const fallback = await prisma.shift.findFirst({ where: { name: "General" } });
  const shift: ShiftRule = emp.shift ?? fallback ?? DEFAULT_SHIFT;
  const settings = await getSettingsMap();
  const weeklyOff = Number(settings["attendance.weeklyOff"] ?? 0);
  const holidays = new Set((await prisma.holiday.findMany({ where: { date: { gte: from, lte: to } } })).map((h) => h.date));
  const [winStart] = shiftWindow(from, shift);
  const [, winEnd] = shiftWindow(to, shift);
  const punches = await prisma.punch.findMany({ where: { employeeId, timestamp: { gte: winStart, lt: winEnd } } });
  const existing = new Map((await prisma.attendanceDay.findMany({ where: { employeeId, date: { gte: from, lte: to } } })).map((d) => [d.date, d]));
  const lockCache = new Map<string, boolean>();

  for (let date = from; date <= to; date = addDays(date, 1)) {
    const ym = date.slice(0, 7);
    if (!lockCache.has(ym)) lockCache.set(ym, await isMonthLocked(Number(ym.slice(0, 4)), Number(ym.slice(5, 7))));
    if (lockCache.get(ym)) continue;
    const prev = existing.get(date);
    if (prev?.manualOverride) continue;
    const [a, b] = shiftWindow(date, shift);
    const mine = punches.filter((p) => p.timestamp >= a && p.timestamp < b).map((p) => p.timestamp);
    if (mine.length === 0) {
      if (prev) await prisma.attendanceDay.delete({ where: { id: prev.id } });
      continue;
    }
    const dow = new Date(`${date}T00:00:00`).getDay();
    const d = deriveDay(mine, shift, date, holidays.has(date), dow === weeklyOff);
    await prisma.attendanceDay.upsert({
      where: { employeeId_date: { employeeId, date } },
      create: { employeeId, date, ...d },
      update: { ...d },
    });
  }
}
