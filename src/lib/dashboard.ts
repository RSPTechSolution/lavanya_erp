/** Pure helpers behind the dashboard's charts. No database access here. */

export type DayRec = { date: string; status: string; lateMinutes: number; otMinutes: number };
export type DayPoint = { date: string; present: number; late: number; otMinutes: number; off: boolean };

const PRESENT = new Set(["P", "HD", "MP"]);

/** Per-date totals: people in (present, half day or missed punch), late arrivals and overtime. */
export function dailySeries(days: DayRec[], dates: string[], offDates: Set<string>): DayPoint[] {
  const by = new Map<string, DayPoint>(dates.map((d) => [d, { date: d, present: 0, late: 0, otMinutes: 0, off: offDates.has(d) }]));
  for (const r of days) {
    const p = by.get(r.date);
    if (!p) continue;
    if (PRESENT.has(r.status)) p.present++;
    if (r.lateMinutes > 0) p.late++;
    p.otMinutes += r.otMinutes;
  }
  return dates.map((d) => by.get(d)!);
}

/** Average share present (0–100) across working days that have any attendance. */
export function weekRate(series: DayPoint[], headcount: number): number | null {
  const work = series.filter((p) => !p.off && p.present > 0);
  if (!work.length || headcount <= 0) return null;
  return (work.reduce((t, p) => t + p.present, 0) / (work.length * headcount)) * 100;
}

type SlipSums = { gross: number; netPay: number; pfEmployee: number; esiEmployee: number; lwfEmployee: number; loanDeduction: number; advanceDeduction: number; otherDeduction: number };
export type FlowPart = { key: "net" | "pf" | "loans" | "esi" | "lwf" | "other"; label: string; value: number };

/** Where gross pay went: net to employees, then each deduction. Parts add up to gross. */
export function payFlow(slips: SlipSums[]): { gross: number; parts: FlowPart[] } {
  const s = (k: keyof SlipSums) => slips.reduce((t, p) => t + p[k], 0);
  const parts: FlowPart[] = [
    { key: "net", label: "Net pay", value: s("netPay") },
    { key: "pf", label: "PF", value: s("pfEmployee") },
    { key: "loans", label: "Loans & advances", value: s("loanDeduction") + s("advanceDeduction") },
    { key: "esi", label: "ESI", value: s("esiEmployee") },
    { key: "lwf", label: "LWF", value: s("lwfEmployee") },
    { key: "other", label: "Other", value: s("otherDeduction") },
  ];
  return { gross: s("gross"), parts: parts.filter((p) => p.key === "net" || p.value > 0) };
}

/** PF and ESI for a month are due on the 15th of the next month. */
export function filingCountdown(year: number, month: number, now: Date) {
  const due = new Date(year, month, 15);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = Math.max(0, Math.round((due.getTime() - today.getTime()) / 86400000));
  return { due, daysLeft, fill: Math.min(1, daysLeft / 15) };
}

/** Newest first; an employee's first punch of the day is "In", the rest "Out". */
export function labelPunches<T extends { employeeId: number; timestamp: Date }>(punches: T[]): (T & { kind: "In" | "Out" })[] {
  const asc = [...punches].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  const seen = new Set<number>();
  const out = asc.map((p) => {
    const kind = seen.has(p.employeeId) ? ("Out" as const) : ("In" as const);
    seen.add(p.employeeId);
    return { ...p, kind };
  });
  return out.reverse();
}
