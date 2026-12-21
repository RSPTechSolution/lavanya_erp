import type { DayStatus } from "@prisma/client";
import { dayStatus, monthDates } from "@/lib/attendance/summary";
import { fmtTime, monthName, ymd } from "@/lib/format";
import type { Cell, Grid, Row } from "./grid";

// The company's own printed sheets. Their wording and layout copy the originals, so they stay in English.

export type SheetShift = { name: string; start: string; end: string };
export type DayRecord = { date: string; status: DayStatus; inTime: Date | null; outTime: Date | null; workedMinutes: number; lateMinutes: number; otMinutes: number };
export type PerformanceDay = {
  status: string; shift: string; in: string; out: string; worked: string; late: string; early: string; ot: string;
  minutes: { worked: number; late: number; early: number; ot: number };
};
export type PersonMonth = { empCode: string; name: string; designation: string | null; days: PerformanceDay[] };

/** The sheets write 7 h 52 min as 7.52; nothing for zero. */
export const hmm = (m: number) => (m > 0 ? `${Math.floor(m / 60)}.${String(m % 60).padStart(2, "0")}` : "");
const dmy = (d: Date | null) => (d ? `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}` : "");
const WORD: Record<DayStatus, string> = { P: "P", HD: "HD", A: "A", MP: "MP", L: "EL", WO: "WO", H: "HLD" };

/** Minutes left before the shift's end; a shift ending at or before its start ends the next morning. */
function earlyMinutes(date: string, out: Date, s: SheetShift): number {
  const end = new Date(`${date}T${s.end}:00`);
  if (s.end <= s.start) end.setDate(end.getDate() + 1);
  return Math.max(0, Math.floor((end.getTime() - out.getTime()) / 60_000));
}

const BLANK: PerformanceDay = { status: "", shift: "", in: "", out: "", worked: "", late: "", early: "", ot: "", minutes: { worked: 0, late: 0, early: 0, ot: 0 } };

/** Every date of the month. Days before joining, after leaving or after `today` are blank. */
export function performanceDays(o: { year: number; month: number; days: DayRecord[]; holidays: Set<string>; weeklyOff: number; shift: SheetShift; doj: Date | null; dol: Date | null; today: string }): PerformanceDay[] {
  const rec = new Map(o.days.map((d) => [d.date, d]));
  const from = o.doj ? ymd(o.doj) : "", to = o.dol ? ymd(o.dol) : "9999";
  return monthDates(o.year, o.month).map((date) => {
    if (date < from || date > to || date > o.today) return BLANK;
    const r = rec.get(date);
    const st = dayStatus(date, r?.status, o.holidays, o.weeklyOff);
    const early = r?.outTime && (st === "P" || st === "HD") ? earlyMinutes(date, r.outTime, o.shift) : 0;
    const minutes = { worked: r?.workedMinutes ?? 0, late: r?.lateMinutes ?? 0, early, ot: r?.otMinutes ?? 0 };
    return {
      status: WORD[st], shift: st === "WO" ? "OFF" : o.shift.name.slice(0, 3).toUpperCase(),
      in: r?.inTime ? fmtTime(r.inTime) : "", out: r?.outTime ? fmtTime(r.outTime) : "",
      worked: hmm(minutes.worked), late: hmm(minutes.late), early: hmm(early), ot: hmm(minutes.ot), minutes,
    };
  });
}

/** Days worked (a half day is 0.5), absent, weekly offs, holidays and leave, as the sheets count them. */
export function countDays(days: PerformanceDay[]) {
  const n = (s: string) => days.filter((d) => d.status === s).length;
  return { present: n("P") + n("HD") / 2, absent: n("A") + n("HD") / 2, weeklyOff: n("WO"), holiday: n("HLD"), leave: n("EL") };
}

const range = (year: number, month: number) => ({ from: dmy(new Date(year, month - 1, 1)), to: dmy(new Date(year, month, 0)) });

export function performanceGrid(o: { company: string; year: number; month: number; people: PersonMonth[] }): Grid {
  const { from, to } = range(o.year, o.month);
  // The original fits each day to its contents, so a day off prints narrow. The totals sit under 1 to 10, which stay wide.
  const count = monthDates(o.year, o.month).length;
  const punched = Array.from({ length: count }, (_, i) => o.people.some((p) => p.days[i]?.in || p.days[i]?.out));
  const parts = punched.map((x, i) => (x || i < 10 || !punched.includes(true) ? 1 : 0.6));
  const unit = (812 - 10 - 49) / parts.reduce((a, b) => a + b, 0);
  const cols = [10, 49, ...parts.map((x) => x * unit)];
  const title = (text: string): Row => ({ box: true, cells: [{ col: 0, span: cols.length, text, bold: true, align: "center" }] });
  const blank: Row = { box: true, cells: [] };
  const block = (p: PersonMonth): Row[] => {
    const line = (label: string, value: (d: PerformanceDay, i: number) => string, align: Cell["align"] = "left"): Row => ({
      box: true, cells: [{ col: 1, text: label, bold: true, clip: true }, ...p.days.map((d, i) => ({ col: i + 2, text: value(d, i), bold: true, align }))],
    });
    const c = countDays(p.days);
    const sum = (k: keyof PerformanceDay["minutes"]) => hmm(p.days.reduce((t, d) => t + d.minutes[k], 0));
    // The original prints the words Hours Worked without a figure.
    const totals: [string, string | number][] = [
      ["Present", c.present], ["Absent", c.absent], ["WeeklyOff", c.weeklyOff], ["Holiday", c.holiday], ["Leave", c.leave],
      ["Overtime", sum("ot")], ["Late", sum("late")], ["EarlyDeparture", sum("early")], ["Hours Worked", ""],
      ["Late Days", String(p.days.filter((d) => d.minutes.late > 0).length)],
    ];
    return [
      { box: true, cells: [
        { col: 0, span: 2, text: "** Code & Name :-", bold: true }, { col: 2, text: p.empCode, bold: true }, { col: 3, span: 3, text: p.name.toUpperCase(), bold: true },
        { col: 7, span: 5, text: `Designation :-  ${(p.designation ?? "").toUpperCase()}`.trim(), bold: true },
      ] },
      line("DATE", (_, i) => String(i + 1).padStart(2, "0")),
      line("SHIFT", (d) => d.shift), line("IN", (d) => d.in, "right"), line("OUT", (d) => d.out, "right"), line("W.HOUR", (d) => d.worked, "right"),
      line("LATE", (d) => d.late, "right"), line("EARLY DEPAT.", (d) => d.early, "right"), line("OT", (d) => d.ot, "right"),
      line("STATUS", (d) => d.status), line("SHIFT ATTENDED", (d) => d.shift),
      blank,
      { box: true, cells: [
        // The original leaves a zero count empty.
        ...totals.map(([label, v], i): Cell => ({ col: 2 + i * 2, span: label === "Late" && !v ? 1 : 2, label, text: v === 0 ? "" : v, bold: true, decimals: 2 })),
      ] },
      blank,
    ];
  };
  return {
    name: "Monthly Performance", landscape: true, cols, rowHeight: 9.45, fontSize: 6.93, font: "Calibri", scale: 0.63, margin: { top: 16, bottom: 14 },
    header: [title(""), title(`Company Name:${o.company.toUpperCase()}`), title(`Monthly Performance from ${from} To ${to}`)],
    blocks: o.people.map(block),
  };
}

export function musterGrid(o: { company: string; year: number; month: number; people: PersonMonth[] }): Grid {
  const { from, to } = range(o.year, o.month);
  const title = (text: string): Row => ({ box: true, cells: [{ col: 0, span: 8, text, bold: true, align: "center" }] });
  const heads: [string, Cell["align"]][] = [["Sr.No", "right"], ["Payroll", "center"], ["Employee's Name", "left"], ["DW", "right"], ["HLD", "left"], ["CL", "left"], ["EL", "left"], ["TOTAL", "center"]];
  // Half days need the .5; whole numbers print plain, as in the original.
  const num = (col: number, v: number, align: Cell["align"] = "right"): Cell => ({ col, text: v, bold: true, align, decimals: Number.isInteger(v) ? 0 : 1 });
  return {
    name: "Muster Roll", landscape: false, cols: [45, 55, 190, 40, 40, 40, 40, 60], rowHeight: 14.8, fontSize: 9.46, font: "Calibri", scale: 0.86, margin: { top: 20, bottom: 20 },
    header: [title(`Company Name:${o.company.toUpperCase()}`), title(`Muster Roll from  : ${from} TO ${to}`), { box: true, cells: heads.map(([text, align], col) => ({ col, text, align, bold: true })) }],
    blocks: o.people.map((p, i) => {
      const c = countDays(p.days), off = c.weeklyOff + c.holiday;
      return [{ box: true, cells: [num(0, i + 1), { col: 1, text: p.empCode, bold: true, align: "center" }, { col: 2, text: p.name.toUpperCase(), bold: true }, num(3, c.present), num(4, off), num(5, 0), num(6, c.leave), num(7, c.present + off + c.leave, "center")] }];
    }),
  };
}

export type WagesRow = {
  empCode: string; name: string; fatherName: string | null; designation: string | null; deviceUserId: string | null; dob: Date | null; mobile: string | null; dol: Date | null; doj: Date | null;
  esiIp: string | null; pfNo: string | null; uan: string | null; bankName: string | null; accountNo: string | null;
  /** Full monthly rate, and its basic + DA part. */
  rate: number; basicRate: number; otRate: number; otMinutes: number;
  work: number; off: number; leave: number; paidDays: number;
  gross: number; otPay: number; pfEmployee: number; eps: number; pfEmployerEpf: number; esiEmployee: number; lwfEmployee: number;
  recovery: number; otherDeduction: number; loanBalance: number; totalDeductions: number; netPay: number;
};

/** The register prints the member number, 10118 of PBLDH00452170000010118 (region, office, 7 + 3 digits, then 7 for the member). */
const pfMember = (no: string | null) => /^[A-Z]{5}\d{10}(\d{7})$/.exec(no?.trim() ?? "")?.[1].replace(/^0+(?=\d)/, "") ?? no;

/** FORM-1 headings: each column's five lines. */
const WAGE_HEADS: { lines: string[]; align: Cell["align"] }[] = [
  { lines: ["Sr.", "No."], align: "left" },
  { lines: ["Employee's Name", "Father's Name", "Designation / Emp Id", "Birth Date / Skill", "Mobile No / Left Date"], align: "left" },
  { lines: ["Join On", "Emp Code", "ESI No", "PF No", "UAN"], align: "left" },
  { lines: ["TW Rate   ", "Basic &", "OT Rate", "OT Min"], align: "right" },
  { lines: ["DAYS", "Work", "Off", "Total"], align: "right" },
  { lines: ["Sick", "Casual", "Earned", "NH Day"], align: "right" },
  { lines: ["Wages", "Amount", "", "OT All"], align: "right" },
  { lines: ["Arr(1)", "Arr(2)", "Arr PF"], align: "right" },
  { lines: ["C.A"], align: "right" },
  { lines: ["S.A", "PDT", "ARREAR"], align: "right" },
  { lines: ["Total", "Amount"], align: "right" },
  { lines: ["ESI", "PF", "FPF", "EPF"], align: "right" },
  { lines: ["", "LWF"], align: "right" },
  { lines: ["", "PDT", "", "Advance"], align: "right" },
  { lines: ["Total   ", "Dedu   ", "ction   ", "L. Bal   "], align: "right" },
  { lines: ["Net", "Amount", "Payable"], align: "right" },
  { lines: ["", "Signature"], align: "right" },
];

export function wagesGrid(o: { company: string; address: string; year: number; month: number; rows: WagesRow[] }): Grid {
  // Measured from the printed register.
  const cols = [55, 310, 120, 120, 75, 100, 115, 98, 109, 308, 213, 99, 205, 105, 98, 103, 167].map((x) => (x * 764) / 2400);
  const title = `Payment of Salary/Wages Register for the month of ${monthName(o.year, o.month).replace(" ", ", ")}`;
  const heads: Row[] = [0, 1, 2, 3, 4].map((n) => ({
    ...(n === 0 ? { h: 13.15, valign: "bottom" as const } : n === 4 ? { h: 12.15, valign: "top" as const, rule: true } : {}),
    cells: WAGE_HEADS.flatMap((h, col): Cell[] => (h.lines[n] ? [{ col, text: h.lines[n], bold: true, align: h.align }] : [])),
  }));
  const block = (r: WagesRow, i: number): Row[] => {
    const v = (col: number, x: number, decimals = 0): Cell[] => (x ? [{ col, text: x, align: "right", decimals }] : []);
    const days = (col: number, x: number): Cell => ({ col, text: x, align: "right", decimals: 1 });
    const s = (col: number, text: string | null, align: Cell["align"] = "left", bold = false): Cell[] => (text ? [{ col, text, align, bold }] : []);
    return [
      { h: 15.15, valign: "bottom", cells: [{ col: 0, text: i + 1, align: "center" }, ...s(1, r.name.toUpperCase(), "left", true), ...s(2, dmy(r.doj)), ...v(3, r.rate), ...v(6, r.gross - r.otPay), ...v(10, r.gross), ...v(11, r.esiEmployee), ...v(14, r.totalDeductions), ...v(15, r.netPay)] },
      { cells: [...s(1, r.fatherName && `S/O ${r.fatherName.toUpperCase()}`), ...s(2, r.empCode), ...v(3, r.basicRate, 2), days(4, r.work), ...v(11, r.pfEmployee), ...v(12, r.lwfEmployee), ...v(13, r.otherDeduction), ...s(16, r.bankName, "right")] },
      { cells: [...s(1, `${(r.designation ?? "").toUpperCase()}${r.deviceUserId ? ` - ${r.deviceUserId}` : ""}`.trim()), ...s(2, r.esiIp), ...v(3, r.otRate, 2), days(4, r.off), ...v(5, r.leave, 1), ...v(11, r.eps), ...s(16, r.accountNo, "right")] },
      { cells: [...s(1, dmy(r.dob)), ...s(2, pfMember(r.pfNo)), ...v(3, r.otMinutes), days(4, r.paidDays), ...v(6, r.otPay), ...v(11, r.pfEmployerEpf), ...v(13, r.recovery), ...v(14, r.loanBalance)] },
      { h: 11.15, valign: "top", rule: true, cells: [...s(1, `${r.mobile ?? ""}  ${dmy(r.dol) || "/ /"}`.trim()), ...s(2, r.uan)] },
    ];
  };
  return {
    name: "Wages Register", landscape: true, cols, rowHeight: 9.15, fontSize: 6.48, font: "Tahoma", scale: 0.81, margin: { top: 62, bottom: 66 }, page: { row: 2, col: 15, span: 2 },
    header: [
      { h: 13, cells: [{ col: 0, span: 17, text: o.company.toUpperCase(), size: 8.1, bold: true, align: "center" }] },
      { cells: [{ col: 0, span: 3, text: "FORM - 1", bold: true }, { col: 5, span: 7, text: o.address.toUpperCase(), bold: true, align: "center" }] },
      { rule: true, cells: [{ col: 0, span: 3, text: "(Under Payment of Wages Act)", bold: true }, { col: 5, span: 7, text: title, bold: true, align: "center" }, { col: 12, text: "WORKER", bold: true, align: "center" }] },
      ...heads,
    ],
    blocks: o.rows.map(block),
  };
}
