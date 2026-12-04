export type DayStatus = "P" | "A" | "HD" | "L" | "WO" | "H" | "MP";

export type ShiftRule = {
  start: string; // "09:00"
  end: string; // "17:00" (earlier than start = ends next day)
  fullDayHours: number;
  halfDayHours: number;
  graceMinutes: number;
  otAllowed: boolean;
  otAfterHours: number;
  /** Unpaid break taken out of the day, e.g. 30 for lunch. Left out = no break. */
  breakMinutes?: number;
};

export type DerivedDay = {
  inTime: Date | null;
  outTime: Date | null;
  workedMinutes: number;
  status: DayStatus;
  otMinutes: number;
  lateMinutes: number;
};

/** Punches closer than this are the same punch (people press twice). */
const DUPLICATE_WINDOW_MS = 2 * 60 * 1000;

/** The break is taken only after this much time in (Factories Act: rest after 5 hours of work). */
const BREAK_AFTER_MINUTES = 5 * 60;

/**
 * Minutes worked from the time between first in and last out, less the shift's break. Nobody short of
 * 5 hours loses anything, and just past 5 hours only the extra is taken, so a few minutes more never pays less.
 */
export function workedAfterBreak(spanMinutes: number, breakMinutes = 0): number {
  return spanMinutes - Math.min(breakMinutes, Math.max(0, spanMinutes - BREAK_AFTER_MINUTES));
}

function at(date: string, hhmm: string): Date {
  return new Date(`${date}T${hhmm}:00`);
}

/**
 * Minutes needed to count as a full present day: halfway between the half-day and full-day marks
 * (6h for an 8h shift with a 4h half day). Below that but at least the half-day mark is HD.
 */
export function presentThresholdMinutes(shift: ShiftRule): number {
  return Math.round(((shift.halfDayHours + shift.fullDayHours) / 2) * 60);
}

export function deriveDay(punches: Date[], shift: ShiftRule, date: string, isHoliday: boolean, isWeeklyOff: boolean): DerivedDay {
  const sorted = [...punches].sort((a, b) => a.getTime() - b.getTime());
  const distinct: Date[] = [];
  for (const p of sorted) {
    const last = distinct[distinct.length - 1];
    if (!last || p.getTime() - last.getTime() > DUPLICATE_WINDOW_MS) distinct.push(p);
  }
  if (distinct.length === 0) {
    return { inTime: null, outTime: null, workedMinutes: 0, otMinutes: 0, lateMinutes: 0, status: isHoliday ? "H" : isWeeklyOff ? "WO" : "A" };
  }
  const inTime = distinct[0];
  const shiftStart = at(date, shift.start);
  const late = inTime.getTime() - shiftStart.getTime() > shift.graceMinutes * 60_000 ? Math.round((inTime.getTime() - shiftStart.getTime()) / 60_000) : 0;
  const offDay: DayStatus | null = isHoliday ? "H" : isWeeklyOff ? "WO" : null;
  if (distinct.length === 1) {
    return { inTime, outTime: null, workedMinutes: 0, otMinutes: 0, lateMinutes: offDay ? 0 : late, status: offDay ?? "MP" };
  }
  const outTime = distinct[distinct.length - 1];
  const worked = workedAfterBreak(Math.round((outTime.getTime() - inTime.getTime()) / 60_000), shift.breakMinutes);
  const ot = shift.otAllowed ? Math.max(0, worked - Math.round(shift.otAfterHours * 60)) : 0;
  const status: DayStatus = worked >= presentThresholdMinutes(shift) ? "P" : worked >= shift.halfDayHours * 60 ? "HD" : "A";
  // Coming in on a paid day off is recorded but never makes the day worth less than staying home.
  if (offDay) return { inTime, outTime, workedMinutes: worked, otMinutes: ot, lateMinutes: 0, status: offDay };
  return { inTime, outTime, workedMinutes: worked, otMinutes: ot, lateMinutes: late, status };
}

/**
 * The punches a day is worked out from. When both times were typed by hand they replace the machine's
 * for that day; otherwise a typed later in-time would lose to the earlier machine punch and never stick.
 * A single typed punch only fills the missing side (a forgotten out-punch), so it joins the machine's.
 */
export function punchesForDay(punches: { timestamp: Date; source: string }[]): Date[] {
  const manual = punches.filter((p) => p.source === "MANUAL");
  return (manual.length >= 2 ? manual : punches).map((p) => p.timestamp);
}

/** Whether a punch counts towards a day: a typed punch by the day it was typed for, others by the shift window [a, b). */
export function belongsToDay(p: { timestamp: Date; forDate?: string | null }, date: string, a: Date, b: Date): boolean {
  return p.forDate ? p.forDate === date : p.timestamp >= a && p.timestamp < b;
}
