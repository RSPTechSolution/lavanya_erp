import type { DayStatus } from "@prisma/client";
import type { Lang } from "@/i18n/langs";
import { loadTermsFor, personIn } from "@/lib/names/display";
import { prisma } from "@/lib/db";
import { getSettingsMap } from "@/lib/settings";
import { addDays, DEFAULT_SHIFT } from "@/lib/attendance/rebuild";
import { deviceTime, unknownUsers } from "./device";
import { sortByCode } from "@/lib/empCode";

type Hours = { start: string; end: string };
type DayTimes = { inTime: Date | null; outTime: Date | null; status: DayStatus };

/** What a worker's line says: at work, gone, OUT forgotten, not in yet, no ID on the machine, or a day status. */
export type RowState = "working" | "left" | "outMissing" | "notCome" | "noId" | DayStatus;

export type TodayRow = { id: number; empCode: string; name: string; inTime: Date | null; outTime: Date | null; late: number; state: RowState };
export type TodayBoard = { date: string; rows: TodayRow[]; present: number; late: number; notCome: number; outMissingYesterday: number };

const RECENT_DAYS = 7;

/** Whether the shift that started on `date` has ended. A night shift ends the next morning. */
function shiftOver(date: string, shift: Hours, now: Date): boolean {
  const night = shift.end < shift.start;
  return now >= new Date(`${night ? addDays(date, 1) : date}T${shift.end}:00`);
}

export function rowState(x: { day: DayTimes | null; shift: Hours; linked: boolean; off: "WO" | "H" | null; date: string; now: Date }): RowState {
  const over = shiftOver(x.date, x.shift, x.now);
  if (x.day?.inTime) return x.day.outTime ? "left" : over ? "outMissing" : "working";
  if (x.day) return x.day.status;
  if (x.off) return x.off;
  if (!x.linked) return "noId";
  return over ? "A" : "notCome";
}

/** Today, one line per active worker with the newest punch first, and the counts above the list. */
export async function todayBoard(now = new Date(), lang: Lang = "en"): Promise<TodayBoard> {
  const date = deviceTime(now).slice(0, 10);
  const yesterday = addDays(date, -1);
  const [employees, days, open, holiday, settings, general] = await Promise.all([
    prisma.employee.findMany({ where: { active: true }, orderBy: { empCode: "asc" }, select: { id: true, empCode: true, name: true, nameHi: true, namePa: true, deviceUserId: true, shift: true } }).then((r) => sortByCode(r)),
    prisma.attendanceDay.findMany({ where: { date, employee: { active: true } } }),
    prisma.attendanceDay.findMany({ where: { date: yesterday, status: "MP", employee: { active: true } }, select: { employeeId: true } }),
    prisma.holiday.findUnique({ where: { date } }),
    getSettingsMap(),
    prisma.shift.findFirst({ where: { name: "General" } }),
  ]);
  const weeklyOff = Number(settings["attendance.weeklyOff"] ?? 0) === new Date(`${date}T00:00:00`).getDay();
  const off = holiday ? "H" : weeklyOff ? "WO" : null;
  const dayOf = new Map(days.map((d) => [d.employeeId, d]));
  const shiftOf = new Map(employees.map((e) => [e.id, e.shift ?? general ?? DEFAULT_SHIFT]));
  const terms = await loadTermsFor(lang);

  const rows = employees.map((e): TodayRow => {
    const d = dayOf.get(e.id) ?? null;
    return {
      id: e.id, empCode: e.empCode, name: personIn(lang, e, terms).name, inTime: d?.inTime ?? null, outTime: d?.outTime ?? null, late: d?.lateMinutes ?? 0,
      state: rowState({ day: d, shift: shiftOf.get(e.id)!, linked: !!e.deviceUserId, off, date, now }),
    };
  });
  const latest = (r: TodayRow) => (r.outTime ?? r.inTime)?.getTime() ?? 0;
  rows.sort((a, b) => latest(b) - latest(a)); // stable: people without a punch stay in code order
  return {
    date, rows,
    present: rows.filter((r) => r.inTime).length,
    late: rows.filter((r) => r.late > 0).length,
    notCome: rows.filter((r) => isMissing(r)).length,
    outMissingYesterday: open.filter((d) => shiftOver(yesterday, shiftOf.get(d.employeeId)!, now)).length,
  };
}

/** Expected today but no punch: not in yet, or absent once the shift is over. */
export const isMissing = (r: { state: RowState }) => r.state === "notCome" || r.state === "A";

export type Unlinked = Awaited<ReturnType<typeof unknownUsers>>[number];

/**
 * People on the machines who match no employee. Those who punched in the last week need linking;
 * the rest are mostly old names the machine still holds.
 */
export async function unlinkedPeople(serials: string[], now = new Date()): Promise<{ recent: Unlinked[]; older: Unlinked[] }> {
  const byPin = new Map<string, Unlinked>();
  for (const u of (await Promise.all(serials.map((s) => unknownUsers(s, Infinity)))).flat()) {
    const had = byPin.get(u.pin);
    byPin.set(u.pin, had ? { pin: u.pin, name: had.name || u.name, waiting: had.waiting + u.waiting, last: had.last > u.last ? had.last : u.last } : u);
  }
  const since = addDays(deviceTime(now).slice(0, 10), -RECENT_DAYS);
  const all = [...byPin.values()].sort((a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : 0));
  return { recent: all.filter((u) => u.last >= since), older: all.filter((u) => u.last < since) };
}
