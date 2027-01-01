import type { DayStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getSettingsMap } from "@/lib/settings";
import { isMonthLocked } from "@/lib/payroll/lock";
import { belongsToDay, deriveDay, punchesForDay, type ShiftRule } from "@/lib/attendance/derive";
import { addDays, DEFAULT_SHIFT, shiftWindow } from "@/lib/attendance/rebuild";

export type HrEmployeeRef = {
  id: number;
  sourceEmployeeId: number | null;
};

export type MergedHrDay = {
  hrEmployeeId: number;
  date: string;
  inTime: Date | null;
  outTime: Date | null;
  workedMinutes: number;
  lateMinutes: number;
  otMinutes: number;
  status: DayStatus;
  leaveTypeId: number | null;
  remarks: string | null;
  manualOverride: boolean;
  editedBy: number | null;
};

function dateWhere(filter: { date?: string; from?: string; to?: string }) {
  if (filter.date) return filter.date;
  if (filter.from && filter.to) return { gte: filter.from, lte: filter.to };
  if (filter.from) return { gte: filter.from };
  if (filter.to) return { lte: filter.to };
  return undefined;
}

/**
 * Merged attendance days for HR employees: HR's own HrAttendanceDay rows take precedence over
 * read-only main AttendanceDay rows (from sourceEmployeeId) so live device punches still appear
 * until HR edits a day.
 */
export async function getHrAttendanceDays(
  hrEmployees: HrEmployeeRef[],
  filter: { date?: string; from?: string; to?: string } = {},
): Promise<MergedHrDay[]> {
  if (hrEmployees.length === 0) return [];
  const hrIds = hrEmployees.map((e) => e.id);
  const sourceToHr = new Map<number, number>();
  for (const e of hrEmployees) {
    if (e.sourceEmployeeId != null) sourceToHr.set(e.sourceEmployeeId, e.id);
  }
  const sourceIds = [...sourceToHr.keys()];
  const dw = dateWhere(filter);

  const [hrDays, mainDays] = await Promise.all([
    prisma.hrAttendanceDay.findMany({
      where: { hrEmployeeId: { in: hrIds }, ...(dw ? { date: dw } : {}) },
    }),
    sourceIds.length > 0
      ? prisma.attendanceDay.findMany({
          where: { employeeId: { in: sourceIds }, ...(dw ? { date: dw } : {}) },
        })
      : Promise.resolve([]),
  ]);

  const merged = new Map<string, MergedHrDay>();
  for (const d of mainDays) {
    const hrEmployeeId = sourceToHr.get(d.employeeId);
    if (!hrEmployeeId) continue;
    merged.set(`${hrEmployeeId}|${d.date}`, {
      hrEmployeeId,
      date: d.date,
      inTime: d.inTime,
      outTime: d.outTime,
      workedMinutes: d.workedMinutes,
      lateMinutes: d.lateMinutes,
      otMinutes: d.otMinutes,
      status: d.status,
      leaveTypeId: d.leaveTypeId,
      remarks: d.remarks,
      manualOverride: d.manualOverride,
      editedBy: d.editedBy,
    });
  }
  for (const d of hrDays) {
    merged.set(`${d.hrEmployeeId}|${d.date}`, {
      hrEmployeeId: d.hrEmployeeId,
      date: d.date,
      inTime: d.inTime,
      outTime: d.outTime,
      workedMinutes: d.workedMinutes,
      lateMinutes: d.lateMinutes,
      otMinutes: d.otMinutes,
      status: d.status,
      leaveTypeId: d.leaveTypeId,
      remarks: d.remarks,
      manualOverride: d.manualOverride,
      editedBy: d.editedBy,
    });
  }
  return [...merged.values()];
}

/** Open missed punches across HR's merged attendance view (excluding dates HR already fixed). */
export async function getHrMissedPunches(
  hrEmployees: HrEmployeeRef[],
  filter: { from?: string; to?: string } = {},
): Promise<MergedHrDay[]> {
  if (hrEmployees.length === 0) return [];
  const hrIds = hrEmployees.map((e) => e.id);
  const sourceToHr = new Map<number, number>();
  for (const e of hrEmployees) {
    if (e.sourceEmployeeId != null) sourceToHr.set(e.sourceEmployeeId, e.id);
  }
  const sourceIds = [...sourceToHr.keys()];
  const dw = dateWhere(filter);

  // Runs on every HR page (the count in the side bar), so it reads the open days only, not the whole history.
  const [hrOpen, mainMp] = await Promise.all([
    prisma.hrAttendanceDay.findMany({
      where: { hrEmployeeId: { in: hrIds }, status: "MP", ...(dw ? { date: dw } : {}) },
    }),
    sourceIds.length > 0
      ? prisma.attendanceDay.findMany({
          where: { employeeId: { in: sourceIds }, status: "MP", ...(dw ? { date: dw } : {}) },
        })
      : Promise.resolve([]),
  ]);

  const hrOwn = mainMp.length
    ? await prisma.hrAttendanceDay.findMany({ where: { date: { in: [...new Set(mainMp.map((d) => d.date))] } }, select: { hrEmployeeId: true, date: true } })
    : [];
  const overriddenKeys = new Set(hrOwn.map((d) => `${d.hrEmployeeId}|${d.date}`));
  const result: MergedHrDay[] = [];

  for (const d of mainMp) {
    const hrEmployeeId = sourceToHr.get(d.employeeId);
    if (!hrEmployeeId) continue;
    if (overriddenKeys.has(`${hrEmployeeId}|${d.date}`)) continue;
    result.push({
      hrEmployeeId,
      date: d.date,
      inTime: d.inTime,
      outTime: d.outTime,
      workedMinutes: d.workedMinutes,
      lateMinutes: d.lateMinutes,
      otMinutes: d.otMinutes,
      status: d.status,
      leaveTypeId: d.leaveTypeId,
      remarks: d.remarks,
      manualOverride: d.manualOverride,
      editedBy: d.editedBy,
    });
  }
  for (const d of hrOpen) {
    result.push({
      hrEmployeeId: d.hrEmployeeId,
      date: d.date,
      inTime: d.inTime,
      outTime: d.outTime,
      workedMinutes: d.workedMinutes,
      lateMinutes: d.lateMinutes,
      otMinutes: d.otMinutes,
      status: d.status,
      leaveTypeId: d.leaveTypeId,
      remarks: d.remarks,
      manualOverride: d.manualOverride,
      editedBy: d.editedBy,
    });
  }
  return result.sort((a, b) => b.date.localeCompare(a.date));
}

/** Late arrivals across HR's merged attendance view. */
export async function getHrLateArrivals(hrEmployees: HrEmployeeRef[], take = 50): Promise<MergedHrDay[]> {
  if (hrEmployees.length === 0) return [];
  const hrIds = hrEmployees.map((e) => e.id);
  const sourceToHr = new Map<number, number>();
  for (const e of hrEmployees) {
    if (e.sourceEmployeeId != null) sourceToHr.set(e.sourceEmployeeId, e.id);
  }
  const sourceIds = [...sourceToHr.keys()];

  const [hrAll, mainLate] = await Promise.all([
    prisma.hrAttendanceDay.findMany({ where: { hrEmployeeId: { in: hrIds } } }),
    sourceIds.length > 0
      ? prisma.attendanceDay.findMany({
          where: { employeeId: { in: sourceIds }, lateMinutes: { gt: 0 } },
          orderBy: { date: "desc" },
          take: take * 2,
        })
      : Promise.resolve([]),
  ]);

  const overriddenKeys = new Set(hrAll.map((d) => `${d.hrEmployeeId}|${d.date}`));
  const result: MergedHrDay[] = [];
  for (const d of mainLate) {
    const hrEmployeeId = sourceToHr.get(d.employeeId);
    if (!hrEmployeeId || overriddenKeys.has(`${hrEmployeeId}|${d.date}`)) continue;
    result.push({
      hrEmployeeId,
      date: d.date,
      inTime: d.inTime,
      outTime: d.outTime,
      workedMinutes: d.workedMinutes,
      lateMinutes: d.lateMinutes,
      otMinutes: d.otMinutes,
      status: d.status,
      leaveTypeId: d.leaveTypeId,
      remarks: d.remarks,
      manualOverride: d.manualOverride,
      editedBy: d.editedBy,
    });
  }
  for (const d of hrAll) {
    if (d.lateMinutes <= 0) continue;
    result.push({
      hrEmployeeId: d.hrEmployeeId,
      date: d.date,
      inTime: d.inTime,
      outTime: d.outTime,
      workedMinutes: d.workedMinutes,
      lateMinutes: d.lateMinutes,
      otMinutes: d.otMinutes,
      status: d.status,
      leaveTypeId: d.leaveTypeId,
      remarks: d.remarks,
      manualOverride: d.manualOverride,
      editedBy: d.editedBy,
    });
  }
  return result.sort((a, b) => b.date.localeCompare(a.date)).slice(0, take);
}

/**
 * Recompute HrAttendanceDay rows from HrPunch (+ main DEVICE punches if sourceEmployeeId is linked).
 * Never mutates main AttendanceDay or Punch tables.
 */
export async function rebuildHrDays(hrEmployeeId: number, from: string, to: string): Promise<void> {
  const emp = await prisma.hrEmployee.findUniqueOrThrow({ where: { id: hrEmployeeId }, include: { shift: true } });
  const fallback = await prisma.shift.findFirst({ where: { name: "General" } });
  const shift: ShiftRule = emp.shift ?? fallback ?? DEFAULT_SHIFT;
  const settings = await getSettingsMap();
  const weeklyOff = Number(settings["attendance.weeklyOff"] ?? 0);
  const holidays = new Set((await prisma.holiday.findMany({ where: { date: { gte: from, lte: to } } })).map((h) => h.date));
  const [winStart] = shiftWindow(from, shift);
  const [, winEnd] = shiftWindow(to, shift);

  const [hrPunches, mainDevicePunches, existing] = await Promise.all([
    prisma.hrPunch.findMany({ where: { hrEmployeeId, OR: [{ timestamp: { gte: winStart, lt: winEnd } }, { forDate: { gte: from, lte: to } }] } }),
    emp.sourceEmployeeId != null
      ? prisma.punch.findMany({
          where: { employeeId: emp.sourceEmployeeId, source: "DEVICE", timestamp: { gte: winStart, lt: winEnd } },
        })
      : Promise.resolve([]),
    prisma.hrAttendanceDay.findMany({ where: { hrEmployeeId, date: { gte: from, lte: to } } }),
  ]);

  const byDateExisting = new Map(existing.map((d) => [d.date, d]));
  const allPunches = [...hrPunches, ...mainDevicePunches].map((p) => ({ timestamp: p.timestamp, source: p.source, forDate: p.forDate }));
  const lockCache = new Map<string, boolean>();

  for (let date = from; date <= to; date = addDays(date, 1)) {
    const ym = date.slice(0, 7);
    if (!lockCache.has(ym)) lockCache.set(ym, await isMonthLocked(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), "HR"));
    if (lockCache.get(ym)) continue;
    const prev = byDateExisting.get(date);
    if (prev?.manualOverride) continue;
    const [a, b] = shiftWindow(date, shift);
    const mine = punchesForDay(allPunches.filter((p) => belongsToDay(p, date, a, b)));
    if (mine.length === 0) {
      if (prev) await prisma.hrAttendanceDay.delete({ where: { id: prev.id } });
      continue;
    }
    const dow = new Date(`${date}T00:00:00`).getDay();
    const d = deriveDay(mine, shift, date, holidays.has(date), dow === weeklyOff);
    await prisma.hrAttendanceDay.upsert({
      where: { hrEmployeeId_date: { hrEmployeeId, date } },
      create: { hrEmployeeId, date, ...d },
      update: { ...d },
    });
  }
}
