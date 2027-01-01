import { prisma } from "@/lib/db";
import { getSettingsMap } from "@/lib/settings";
import { isMonthLocked } from "@/lib/payroll/lock";
import { loadBalances, loadLeaveDays, leaveDayValue, type Side } from "./balance";
import { getHrAttendanceDays } from "@/lib/hr/attendance";

type Status = "P" | "A" | "HD" | "L" | "WO" | "H" | "MP";
type Write = { date: string; status: Status; leaveTypeId: number | null };

const MAX_DAYS = 366;
const addDay = (d: string) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + 1);
  return x.toISOString().slice(0, 10);
};
const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));

/** Write manual days on one side, each with its status and leave type. */
async function writeDays(side: Side, personId: number, days: Write[], userId: number, remarks: string | null) {
  await prisma.$transaction(
    days.map((d) => {
      const data = { status: d.status, leaveTypeId: d.leaveTypeId, manualOverride: true, editedBy: userId, ...(remarks ? { remarks } : {}) };
      return side === "ADMIN"
        ? prisma.attendanceDay.upsert({ where: { employeeId_date: { employeeId: personId, date: d.date } }, create: { employeeId: personId, date: d.date, ...data }, update: data })
        : prisma.hrAttendanceDay.upsert({ where: { hrEmployeeId_date: { hrEmployeeId: personId, date: d.date } }, create: { hrEmployeeId: personId, date: d.date, ...data }, update: data });
    }),
  );
}

/** How much of `leaveTypeId` each date already uses, as this side sees it. */
async function usedOn(side: Side, personId: number, from: string, to: string, leaveTypeId: number) {
  const m = new Map<string, number>();
  for (const d of await loadLeaveDays(side, [personId], from, to)) if (d.leaveTypeId === leaveTypeId) m.set(d.date, leaveDayValue(d.status, d.leaveTypeId));
  return m;
}

/** Mark one day as leave of a type (L = a whole day, HD = the other half), if the balance for that day's year allows it. */
export async function markLeaveDay(o: { side: Side; personId: number; date: string; status: "L" | "HD"; leaveTypeId: number | null; userId: number; remarks: string | null }): Promise<{ ok: true } | { ok: false; reason: "noBalance"; code: string; left: number }> {
  if (o.leaveTypeId != null) {
    const need = o.status === "L" ? 1 : 0.5;
    const bal = (await loadBalances(o.side, [o.personId], Number(o.date.slice(0, 4)))).get(o.personId)?.get(o.leaveTypeId);
    const already = (await usedOn(o.side, o.personId, o.date, o.date, o.leaveTypeId)).get(o.date) ?? 0;
    const left = (bal?.balance ?? 0) + already;
    if (left < need) {
      const t = await prisma.leaveType.findUnique({ where: { id: o.leaveTypeId }, select: { code: true } });
      return { ok: false, reason: "noBalance", code: t?.code ?? "", left: Math.max(0, bal?.balance ?? 0) };
    }
  }
  await writeDays(o.side, o.personId, [{ date: o.date, status: o.status, leaveTypeId: o.leaveTypeId }], o.userId, o.remarks);
  return { ok: true };
}

export type RangeResult = { ok: true; leave: string[]; absent: string[]; skipped: string[] } | { ok: false; reason: "locked"; month: string } | { ok: false; reason: "badRange" };

/**
 * Mark leave of one type from `from` to `to`. Weekly offs, holidays and days the person worked are skipped.
 * Working days take leave in date order while that year's balance lasts; the rest are marked Absent.
 * If any month in the range is locked, nothing is written.
 */
export async function markLeaveRange(o: { side: Side; personId: number; leaveTypeId: number; from: string; to: string; userId: number; remarks: string | null }): Promise<RangeResult> {
  if (!isDate(o.from) || !isDate(o.to) || o.from > o.to) return { ok: false, reason: "badRange" };
  const dates: string[] = [];
  for (let d = o.from; d <= o.to; d = addDay(d)) {
    dates.push(d);
    if (dates.length > MAX_DAYS) return { ok: false, reason: "badRange" };
  }
  for (const m of [...new Set(dates.map((d) => d.slice(0, 7)))]) {
    if (await isMonthLocked(Number(m.slice(0, 4)), Number(m.slice(5, 7)), o.side)) return { ok: false, reason: "locked", month: m };
  }

  const [settings, holidays, current, used] = await Promise.all([
    getSettingsMap(),
    prisma.holiday.findMany({ where: { date: { gte: o.from, lte: o.to } }, select: { date: true } }),
    currentStatuses(o.side, o.personId, o.from, o.to),
    usedOn(o.side, o.personId, o.from, o.to, o.leaveTypeId),
  ]);
  const weeklyOff = Number(settings["attendance.weeklyOff"]);
  const holiday = new Set(holidays.map((h) => h.date));
  const left = new Map<number, number>();
  for (const y of [...new Set(dates.map((d) => Number(d.slice(0, 4))))]) {
    left.set(y, (await loadBalances(o.side, [o.personId], y)).get(o.personId)?.get(o.leaveTypeId)?.balance ?? 0);
  }

  const result = { ok: true as const, leave: [] as string[], absent: [] as string[], skipped: [] as string[] };
  const writes: Write[] = [];
  for (const d of dates) {
    const st = current.get(d);
    if (new Date(`${d}T00:00:00`).getDay() === weeklyOff || holiday.has(d) || st === "P" || st === "HD" || st === "MP" || st === "WO" || st === "H") {
      result.skipped.push(d);
      continue;
    }
    const y = Number(d.slice(0, 4));
    const have = left.get(y)! + (used.get(d) ?? 0);
    if (have >= 1) {
      left.set(y, have - 1);
      result.leave.push(d);
      writes.push({ date: d, status: "L", leaveTypeId: o.leaveTypeId });
    } else {
      left.set(y, have);
      result.absent.push(d);
      writes.push({ date: d, status: "A", leaveTypeId: null });
    }
  }
  if (writes.length) await writeDays(o.side, o.personId, writes, o.userId, o.remarks);
  return result;
}

/** The status each date has now, as this side sees it. */
async function currentStatuses(side: Side, personId: number, from: string, to: string): Promise<Map<string, string>> {
  if (side === "ADMIN") {
    const rows = await prisma.attendanceDay.findMany({ where: { employeeId: personId, date: { gte: from, lte: to } }, select: { date: true, status: true } });
    return new Map(rows.map((r) => [r.date, r.status]));
  }
  const p = await prisma.hrEmployee.findUnique({ where: { id: personId }, select: { id: true, sourceEmployeeId: true } });
  if (!p) return new Map();
  return new Map((await getHrAttendanceDays([p], { from, to })).map((d) => [d.date, d.status]));
}
