import crypto from "node:crypto";
import type { DayStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ForbiddenError, type SessionUser } from "@/lib/session";
import { getSettingsMap } from "@/lib/settings";
import { isMonthLocked } from "@/lib/payroll/lock";
import { addDays } from "@/lib/attendance/dates";
import { DEFAULT_SHIFT } from "@/lib/attendance/rebuild";
import { presentThresholdMinutes, workedAfterBreak, type ShiftRule } from "@/lib/attendance/derive";
import { monthDates } from "@/lib/attendance/summary";
import { monthName } from "@/lib/format";
import { parseMusterRollPdf } from "./musterPdf";

export type PdfImportResult = {
  errors?: { row: number; message: string }[];
  month?: string;
  days?: number;
  people?: number;
  skipped?: { empCode: string; name: string }[];
};

const pad = (n: number) => String(n).padStart(2, "0");

function ymdLocal(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function dateAtMinute(baseDate: string, totalMinutes: number): Date {
  const dayOffset = Math.floor(totalMinutes / 1440);
  const mod = ((totalMinutes % 1440) + 1440) % 1440;
  const d = dayOffset === 0 ? baseDate : addDays(baseDate, dayOffset);
  return new Date(`${d}T${pad(Math.floor(mod / 60))}:${pad(mod % 60)}:00`);
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Pick random IN/OUT timestamps within the shift's grace window and end window (+20 min)
 * such that lateMinutes = 0, otMinutes = 0, and workedMinutes qualifies as full Present (P).
 */
export function randomShiftTimes(date: string, shift: ShiftRule): { inTime: Date; outTime: Date; workedMinutes: number } {
  const startMin = toMinutes(shift.start);
  const rawEndMin = toMinutes(shift.end);
  const endMin = rawEndMin < startMin ? rawEndMin + 1440 : rawEndMin;

  let inLow = startMin - 10;
  const inHigh = startMin + Math.min(Math.max(0, shift.graceMinutes), 10);
  const outLow = endMin;
  let outHigh = endMin + 20;

  if (shift.otAllowed) {
    const maxWorked = Math.floor(shift.otAfterHours * 60);
    const br = shift.breakMinutes ?? 0;
    const maxSpan = maxWorked + br;
    // Keep IN late enough that even OUT at shift end never triggers OT.
    inLow = Math.min(inHigh, Math.max(inLow, outLow - maxSpan));
  }

  const inMin = crypto.randomInt(Math.min(inLow, inHigh), inHigh + 1);

  if (shift.otAllowed) {
    const maxWorked = Math.floor(shift.otAfterHours * 60);
    const br = shift.breakMinutes ?? 0;
    const maxSpan = maxWorked + br;
    const otCapOut = inMin + maxSpan;
    if (otCapOut < outHigh) outHigh = Math.max(outLow, otCapOut);
  }

  const minWorked = presentThresholdMinutes(shift);
  if (outHigh - inMin < minWorked) {
    outHigh = Math.max(outHigh, inMin + minWorked + (shift.breakMinutes ?? 0));
  }

  const effectiveOutLow = Math.min(outLow, outHigh);
  const outMin = crypto.randomInt(effectiveOutLow, outHigh + 1);

  const inTime = dateAtMinute(date, inMin);
  const outTime = dateAtMinute(date, outMin);
  const span = Math.round((outTime.getTime() - inTime.getTime()) / 60_000);
  const workedMinutes = workedAfterBreak(span, shift.breakMinutes);
  return { inTime, outTime, workedMinutes };
}

/**
 * Admin-only import of a monthly Muster Roll PDF (e.g. NOV 26.pdf) directly into HR tables
 * (HrPunch & HrAttendanceDay). Checks Admin's main AttendanceDay to align Present/Absent dates
 * where available, and generates random IN/OUT times without OT. Never modifies Admin tables.
 */
export async function importHrMusterPdf(buf: Buffer, user: Pick<SessionUser, "id" | "role">): Promise<PdfImportResult> {
  if (user.role !== "ADMIN") throw new ForbiddenError();

  const parsed = await parseMusterRollPdf(buf);
  if (parsed.errors.length || !parsed.year || !parsed.month) {
    return { errors: parsed.errors.length ? parsed.errors : [{ row: 0, message: "Could not read month from PDF." }] };
  }

  const { year, month, rows } = parsed;
  const ym = `${year}-${pad(month)}`;
  if (await isMonthLocked(year, month, "HR")) {
    return { errors: [{ row: 0, message: `${monthName(year, month)} is locked for HR. Unlock it first.` }] };
  }

  const dates = monthDates(year, month);
  const [hrEmployees, settings, hol, general] = await Promise.all([
    prisma.hrEmployee.findMany({ include: { shift: true } }),
    getSettingsMap(),
    prisma.holiday.findMany({ where: { date: { gte: dates[0], lte: dates[dates.length - 1] } } }),
    prisma.shift.findFirst({ where: { name: "General" } }),
  ]);

  const hrByCode = new Map(hrEmployees.map((e) => [e.empCode.toLowerCase(), e]));
  const matched: { row: (typeof rows)[number]; emp: (typeof hrEmployees)[number] }[] = [];
  const skipped: { empCode: string; name: string }[] = [];

  for (const r of rows) {
    const emp = hrByCode.get(r.empCode.toLowerCase());
    if (!emp) skipped.push({ empCode: r.empCode, name: r.name });
    else matched.push({ row: r, emp });
  }

  if (matched.length === 0) {
    return { month: ym, days: 0, people: 0, skipped };
  }

  const sourceIds = matched.map((m) => m.emp.sourceEmployeeId).filter((id): id is number => id != null);
  const mainDays = sourceIds.length
    ? await prisma.attendanceDay.findMany({
        where: { employeeId: { in: sourceIds }, date: { gte: dates[0], lte: dates[dates.length - 1] } },
        select: { employeeId: true, date: true, status: true },
      })
    : [];

  const mainByEmp = new Map<number, Map<string, DayStatus>>();
  for (const d of mainDays) {
    const m = mainByEmp.get(d.employeeId) ?? new Map<string, DayStatus>();
    m.set(d.date, d.status);
    mainByEmp.set(d.employeeId, m);
  }

  const holidays = new Set(hol.map((h) => h.date));
  const weeklyOff = Number(settings["attendance.weeklyOff"] ?? 0);
  const offDates = dates.filter((d) => holidays.has(d) || new Date(`${d}T00:00:00`).getDay() === weeklyOff);
  const workDates = dates.filter((d) => !holidays.has(d) && new Date(`${d}T00:00:00`).getDay() !== weeklyOff);

  const punchesToCreate: { hrEmployeeId: number; timestamp: Date; source: "MANUAL"; createdBy: number; forDate: string }[] = [];
  const daysToCreate: {
    hrEmployeeId: number;
    date: string;
    inTime: Date | null;
    outTime: Date | null;
    workedMinutes: number;
    lateMinutes: number;
    otMinutes: number;
    status: DayStatus;
    manualOverride: boolean;
    editedBy: number;
  }[] = [];

  let totalPresentDays = 0;

  for (const { row, emp } of matched) {
    const shift: ShiftRule = emp.shift ?? general ?? DEFAULT_SHIFT;
    const dojKey = emp.doj ? ymdLocal(emp.doj) : null;
    const dolKey = emp.dol ? ymdLocal(emp.dol) : null;
    const employed = (d: string) => (!dojKey || d >= dojKey) && (!dolKey || d <= dolKey);

    const empWork = workDates.filter(employed);
    const workPool = empWork.length >= row.dw ? empWork : workDates;
    const empOff = offDates.filter(employed);
    const offPool = empOff.length >= row.hld ? empOff : offDates;

    const mainMap = emp.sourceEmployeeId != null ? (mainByEmp.get(emp.sourceEmployeeId) ?? new Map<string, DayStatus>()) : new Map<string, DayStatus>();
    const isMainPresent = (d: string) => {
      const s = mainMap.get(d);
      return s === "P" || s === "HD" || s === "MP";
    };
    const isMainLeave = (d: string) => mainMap.get(d) === "L";

    const presentCandidates = shuffle(workPool.filter(isMainPresent));
    const leaveCandidates = shuffle(workPool.filter((d) => !isMainPresent(d) && isMainLeave(d)));
    const absentCandidates = shuffle(workPool.filter((d) => !isMainPresent(d) && !isMainLeave(d)));
    const offPresentCandidates = shuffle(offPool.filter(isMainPresent));
    const offOtherCandidates = shuffle(offPool.filter((d) => !isMainPresent(d)));

    const dwTarget = Math.min(Math.max(0, Math.round(row.dw)), dates.length);
    const presentSet = new Set<string>();
    for (const pool of [presentCandidates, absentCandidates, leaveCandidates, offPresentCandidates, offOtherCandidates]) {
      for (const d of pool) {
        if (presentSet.size >= dwTarget) break;
        presentSet.add(d);
      }
      if (presentSet.size >= dwTarget) break;
    }

    const leaveTarget = Math.max(0, Math.round(row.cl + row.el));
    const leaveSet = new Set<string>();
    for (const pool of [leaveCandidates, absentCandidates, presentCandidates]) {
      for (const d of pool) {
        if (leaveSet.size >= leaveTarget) break;
        if (!presentSet.has(d)) leaveSet.add(d);
      }
      if (leaveSet.size >= leaveTarget) break;
    }

    const hldTarget = Math.max(0, Math.round(row.hld));
    const hldSet = new Set<string>();
    const sortedOffs = [...offPool].sort((a, b) => {
      const ah = holidays.has(a) ? 0 : 1;
      const bh = holidays.has(b) ? 0 : 1;
      return ah !== bh ? ah - bh : a < b ? -1 : 1;
    });
    for (const d of sortedOffs) {
      if (hldSet.size >= hldTarget) break;
      if (!presentSet.has(d) && !leaveSet.has(d)) hldSet.add(d);
    }

    for (const date of dates) {
      if (presentSet.has(date)) {
        const { inTime, outTime, workedMinutes } = randomShiftTimes(date, shift);
        punchesToCreate.push(
          { hrEmployeeId: emp.id, timestamp: inTime, source: "MANUAL", createdBy: user.id, forDate: date },
          { hrEmployeeId: emp.id, timestamp: outTime, source: "MANUAL", createdBy: user.id, forDate: date },
        );
        daysToCreate.push({
          hrEmployeeId: emp.id,
          date,
          inTime,
          outTime,
          workedMinutes,
          lateMinutes: 0,
          otMinutes: 0,
          status: "P",
          manualOverride: false,
          editedBy: user.id,
        });
        totalPresentDays++;
      } else if (leaveSet.has(date)) {
        daysToCreate.push({
          hrEmployeeId: emp.id,
          date,
          inTime: null,
          outTime: null,
          workedMinutes: 0,
          lateMinutes: 0,
          otMinutes: 0,
          status: "L",
          manualOverride: true,
          editedBy: user.id,
        });
      } else if (hldSet.has(date)) {
        daysToCreate.push({
          hrEmployeeId: emp.id,
          date,
          inTime: null,
          outTime: null,
          workedMinutes: 0,
          lateMinutes: 0,
          otMinutes: 0,
          status: holidays.has(date) ? "H" : "WO",
          manualOverride: true,
          editedBy: user.id,
        });
      } else {
        daysToCreate.push({
          hrEmployeeId: emp.id,
          date,
          inTime: null,
          outTime: null,
          workedMinutes: 0,
          lateMinutes: 0,
          otMinutes: 0,
          status: "A",
          manualOverride: true,
          editedBy: user.id,
        });
      }
    }
  }

  const matchedIds = matched.map((m) => m.emp.id);
  const monthStart = new Date(`${dates[0]}T00:00:00`);
  const monthEndNextDay = new Date(`${addDays(dates[dates.length - 1], 1)}T23:59:59`);

  await prisma.$transaction(
    async (tx) => {
      await tx.hrPunch.deleteMany({
        where: {
          hrEmployeeId: { in: matchedIds },
          OR: [{ forDate: { in: dates } }, { forDate: null, timestamp: { gte: monthStart, lte: monthEndNextDay } }],
        },
      });
      await tx.hrAttendanceDay.deleteMany({
        where: { hrEmployeeId: { in: matchedIds }, date: { in: dates } },
      });
      if (punchesToCreate.length) await tx.hrPunch.createMany({ data: punchesToCreate });
      if (daysToCreate.length) await tx.hrAttendanceDay.createMany({ data: daysToCreate });
    },
    { timeout: 60_000 },
  );

  return { month: ym, days: totalPresentDays, people: matched.length, skipped };
}
