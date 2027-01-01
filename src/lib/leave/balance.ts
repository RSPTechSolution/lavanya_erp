import type { DayStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getHrAttendanceDays } from "@/lib/hr/attendance";
import { listLeaveTypes } from "./types";

export type Side = "ADMIN" | "HR";
export type BalanceRow = { opening: number; quota: number; adjusted: number; taken: number; balance: number };
export type LeaveDay = { personId: number; date: string; status: DayStatus; leaveTypeId: number | null };

/** How much of a leave balance one day uses: a typed L is 1, a typed HD ½ (the other half was worked). */
export function leaveDayValue(status: string, leaveTypeId: number | null): number {
  if (leaveTypeId == null) return 0;
  return status === "L" ? 1 : status === "HD" ? 0.5 : 0;
}

/** A year's quota for someone who joined on `doj`: the months from the joining month to December, rounded to whole days. */
export function proRataQuota(quota: number, doj: Date | null, year: number): number {
  if (!doj || doj.getFullYear() < year) return quota;
  if (doj.getFullYear() > year) return 0;
  return Math.round((quota * (12 - doj.getMonth())) / 12);
}

/**
 * One type's balance for `year`. Years chain from `firstYear` (the first year the app has anything for this person):
 * each year's unused days carry into the next, never below 0 and never above `carryMax`.
 */
export function computeBalance(o: { year: number; firstYear: number; quota: number; carryMax: number; doj: Date | null; taken: Map<number, number>; adjusted: Map<number, number> }): BalanceRow {
  let opening = 0;
  for (let y = Math.min(o.firstYear, o.year); ; y++) {
    const quota = proRataQuota(o.quota, o.doj, y);
    const adjusted = o.adjusted.get(y) ?? 0;
    const taken = o.taken.get(y) ?? 0;
    const balance = opening + quota + adjusted - taken;
    if (y === o.year) return { opening, quota, adjusted, taken, balance };
    opening = Math.min(Math.max(balance, 0), o.carryMax);
  }
}

const yearOf = (date: string) => Number(date.slice(0, 4));

/** Every L and HD day (with a type or without) of these people between `from` and `to`, as that side sees them. */
export async function loadLeaveDays(side: Side, personIds: number[], from: string, to: string): Promise<LeaveDay[]> {
  if (!personIds.length) return [];
  if (side === "ADMIN") {
    const rows = await prisma.attendanceDay.findMany({
      where: { employeeId: { in: personIds }, date: { gte: from, lte: to }, status: { in: ["L", "HD"] } },
      select: { employeeId: true, date: true, status: true, leaveTypeId: true },
      orderBy: { date: "asc" },
    });
    return rows.map((r) => ({ personId: r.employeeId, date: r.date, status: r.status, leaveTypeId: r.leaveTypeId }));
  }
  const people = await prisma.hrEmployee.findMany({ where: { id: { in: personIds } }, select: { id: true, sourceEmployeeId: true } });
  const days = await getHrAttendanceDays(people, { from, to });
  return days
    .filter((d) => d.status === "L" || d.status === "HD")
    .map((d) => ({ personId: d.hrEmployeeId, date: d.date, status: d.status, leaveTypeId: d.leaveTypeId }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** The first year the app has a day or an adjustment for each person. */
async function firstDataYears(side: Side, personIds: number[]): Promise<Map<number, number>> {
  const first = new Map<number, number>();
  const keep = (id: number, y: number | null | undefined) => {
    if (y == null || Number.isNaN(y)) return;
    first.set(id, Math.min(first.get(id) ?? y, y));
  };
  const adj = await prisma.leaveAdjustment.groupBy({
    by: side === "ADMIN" ? ["employeeId"] : ["hrEmployeeId"],
    where: side === "ADMIN" ? { side, employeeId: { in: personIds } } : { side, hrEmployeeId: { in: personIds } },
    _min: { year: true },
  });
  for (const a of adj) keep((side === "ADMIN" ? a.employeeId : a.hrEmployeeId)!, a._min.year);
  if (side === "ADMIN") {
    const d = await prisma.attendanceDay.groupBy({ by: ["employeeId"], where: { employeeId: { in: personIds } }, _min: { date: true } });
    for (const r of d) if (r._min.date) keep(r.employeeId, yearOf(r._min.date));
    return first;
  }
  const people = await prisma.hrEmployee.findMany({ where: { id: { in: personIds } }, select: { id: true, sourceEmployeeId: true } });
  const h = await prisma.hrAttendanceDay.groupBy({ by: ["hrEmployeeId"], where: { hrEmployeeId: { in: personIds } }, _min: { date: true } });
  for (const r of h) if (r._min.date) keep(r.hrEmployeeId, yearOf(r._min.date));
  const bySource = new Map(people.filter((p) => p.sourceEmployeeId != null).map((p) => [p.sourceEmployeeId!, p.id]));
  if (bySource.size) {
    const m = await prisma.attendanceDay.groupBy({ by: ["employeeId"], where: { employeeId: { in: [...bySource.keys()] } }, _min: { date: true } });
    for (const r of m) if (r._min.date) keep(bySource.get(r.employeeId)!, yearOf(r._min.date));
  }
  return first;
}

/** Balance of every leave type for these people in `year`, on one side: person id → leave type id → row. */
export async function loadBalances(side: Side, personIds: number[], year: number): Promise<Map<number, Map<number, BalanceRow>>> {
  const out = new Map<number, Map<number, BalanceRow>>();
  if (!personIds.length) return out;
  const [types, people, first, adjustments] = await Promise.all([
    listLeaveTypes(),
    side === "ADMIN"
      ? prisma.employee.findMany({ where: { id: { in: personIds } }, select: { id: true, doj: true } })
      : prisma.hrEmployee.findMany({ where: { id: { in: personIds } }, select: { id: true, doj: true } }),
    firstDataYears(side, personIds),
    prisma.leaveAdjustment.findMany({
      where: { side, year: { lte: year }, ...(side === "ADMIN" ? { employeeId: { in: personIds } } : { hrEmployeeId: { in: personIds } }) },
      select: { employeeId: true, hrEmployeeId: true, leaveTypeId: true, year: true, days: true },
    }),
  ]);
  const earliest = Math.min(year, ...[...first.values()]);
  const days = await loadLeaveDays(side, personIds, `${Math.max(earliest, year - 10)}-01-01`, `${year}-12-31`);

  // person → type → year → days
  const taken = new Map<string, Map<number, number>>();
  const adjusted = new Map<string, Map<number, number>>();
  const add = (m: Map<string, Map<number, number>>, key: string, y: number, v: number) => {
    const byYear = m.get(key) ?? new Map<number, number>();
    byYear.set(y, (byYear.get(y) ?? 0) + v);
    m.set(key, byYear);
  };
  for (const d of days) {
    const v = leaveDayValue(d.status, d.leaveTypeId);
    if (v) add(taken, `${d.personId}|${d.leaveTypeId}`, yearOf(d.date), v);
  }
  for (const a of adjustments) add(adjusted, `${side === "ADMIN" ? a.employeeId : a.hrEmployeeId}|${a.leaveTypeId}`, a.year, a.days);

  for (const p of people) {
    const dojYear = p.doj ? p.doj.getFullYear() : null;
    const dataYear = first.get(p.id) ?? year;
    // From the later of joining and the first data, but never more than ten years back.
    const firstYear = Math.max(year - 10, Math.min(year, dojYear != null ? Math.max(dojYear, dataYear) : dataYear));
    const rows = new Map<number, BalanceRow>();
    for (const t of types) {
      const key = `${p.id}|${t.id}`;
      rows.set(t.id, computeBalance({ year, firstYear, quota: t.quota, carryMax: t.carryMax, doj: p.doj, taken: taken.get(key) ?? new Map(), adjusted: adjusted.get(key) ?? new Map() }));
    }
    out.set(p.id, rows);
  }
  return out;
}

/** Add or take away days of one type for one person and year, with a reason. */
export async function addAdjustment(o: { side: Side; personId: number; leaveTypeId: number; year: number; days: number; reason: string; userId: number }): Promise<{ ok: true } | { ok: false; error: "badDays" | "shortReason" }> {
  if (!Number.isFinite(o.days) || o.days === 0 || !Number.isInteger(o.days * 2) || Math.abs(o.days) > 366) return { ok: false, error: "badDays" };
  const reason = o.reason.trim();
  if (reason.length < 5) return { ok: false, error: "shortReason" };
  await prisma.leaveAdjustment.create({
    data: { side: o.side, ...(o.side === "ADMIN" ? { employeeId: o.personId } : { hrEmployeeId: o.personId }), leaveTypeId: o.leaveTypeId, year: o.year, days: o.days, reason, userId: o.userId },
  });
  return { ok: true };
}
