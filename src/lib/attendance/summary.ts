import type { DayStatus } from "./derive";

export type MonthSummary = {
  daysInMonth: number;
  present: number;
  halfDays: number;
  paidLeave: number;
  weeklyOffs: number;
  holidays: number;
  absent: number;
  missedPunch: number;
  notEmployed: number;
  otMinutes: number;
};

export function monthDates(year: number, month: number): string[] {
  const n = new Date(year, month, 0).getDate();
  const mm = String(month).padStart(2, "0");
  return Array.from({ length: n }, (_, i) => `${year}-${mm}-${String(i + 1).padStart(2, "0")}`);
}

/** Effective status of a calendar day: the recorded one, else holiday / weekly off / absent. */
export function dayStatus(date: string, recorded: DayStatus | undefined, holidays: Set<string>, weeklyOff: number): DayStatus {
  if (recorded) return recorded;
  if (holidays.has(date)) return "H";
  if (new Date(`${date}T00:00:00`).getDay() === weeklyOff) return "WO";
  return "A";
}

export function summarizeMonth(input: {
  year: number;
  month: number;
  days: { date: string; status: DayStatus; otMinutes: number; leaveTypeId?: number | null }[];
  holidays: Set<string>;
  weeklyOff: number;
  doj: Date | null;
  dol: Date | null;
}): MonthSummary {
  const rec = new Map(input.days.map((d) => [d.date, d]));
  const dates = monthDates(input.year, input.month);
  const s: MonthSummary = { daysInMonth: dates.length, present: 0, halfDays: 0, paidLeave: 0, weeklyOffs: 0, holidays: 0, absent: 0, missedPunch: 0, notEmployed: 0, otMinutes: 0 };
  const dojKey = input.doj ? ymdLocal(input.doj) : null;
  const dolKey = input.dol ? ymdLocal(input.dol) : null;
  for (const date of dates) {
    if ((dojKey && date < dojKey) || (dolKey && date > dolKey)) {
      s.notEmployed++;
      continue;
    }
    const r = rec.get(date);
    s.otMinutes += r?.otMinutes ?? 0;
    switch (dayStatus(date, r?.status, input.holidays, input.weeklyOff)) {
      case "P": s.present++; break;
      // A half day whose other half is leave is paid in full: half present, half leave.
      case "HD": if (r?.leaveTypeId != null) { s.present += 0.5; s.paidLeave += 0.5; } else s.halfDays++; break;
      case "L": s.paidLeave++; break;
      case "WO": s.weeklyOffs++; break;
      case "H": s.holidays++; break;
      case "MP": s.missedPunch++; break;
      default: s.absent++;
    }
  }
  return s;
}

function ymdLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
