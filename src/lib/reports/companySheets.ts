import type { DayStatus } from "@prisma/client";
import { dayStatus, monthDates } from "@/lib/attendance/summary";
import { fmtTime, monthName, ymd } from "@/lib/format";
import type { Cell, Grid, Row } from "./grid";

// The company's own printed sheets. Their wording and layout copy the originals, so they stay in English.

export type SheetShift = { name: string; start: string; end: string };
export type DayRecord = { date: string; status: DayStatus; inTime: Date | null; outTime: Date | null; workedMinutes: number; lateMinutes: number; otMinutes: number; leaveTypeId?: number | null };
export type PerformanceDay = {
  status: string; shift: string; in: string; out: string; worked: string; late: string; early: string; ot: string;
  minutes: { worked: number; late: number; early: number; ot: number };
  /** Leave on this day (1, or ½ beside a half day worked) and its type's code; "" for none or no type. */
  leave: number; leaveCode: string;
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

const BLANK: PerformanceDay = { status: "", shift: "", in: "", out: "", worked: "", late: "", early: "", ot: "", minutes: { worked: 0, late: 0, early: 0, ot: 0 }, leave: 0, leaveCode: "" };

/** Every date of the month. Days before joining, after leaving or after `today` are blank. */
export function performanceDays(o: { year: number; month: number; days: DayRecord[]; holidays: Set<string>; weeklyOff: number; shift: SheetShift; doj: Date | null; dol: Date | null; today: string; leaveCodes?: Map<number, string> }): PerformanceDay[] {
  const rec = new Map(o.days.map((d) => [d.date, d]));
  const from = o.doj ? ymd(o.doj) : "", to = o.dol ? ymd(o.dol) : "9999";
  return monthDates(o.year, o.month).map((date) => {
    if (date < from || date > to || date > o.today) return BLANK;
    const r = rec.get(date);
    const st = dayStatus(date, r?.status, o.holidays, o.weeklyOff);
    const early = r?.outTime && (st === "P" || st === "HD") ? earlyMinutes(date, r.outTime, o.shift) : 0;
    const minutes = { worked: r?.workedMinutes ?? 0, late: r?.lateMinutes ?? 0, early, ot: r?.otMinutes ?? 0 };
    const leaveCode = r?.leaveTypeId != null && (st === "L" || st === "HD") ? (o.leaveCodes?.get(r.leaveTypeId) ?? "") : "";
    // A whole day of leave prints its type's code; leave without a type keeps the sheet's EL. A half day stays HD.
    const leave = st === "L" ? 1 : st === "HD" && r?.leaveTypeId != null ? 0.5 : 0;
    return {
      leave, leaveCode,
      status: st === "L" ? leaveCode || WORD.L : WORD[st], shift: st === "WO" ? "OFF" : o.shift.name.slice(0, 3).toUpperCase(),
      in: r?.inTime ? fmtTime(r.inTime) : "", out: r?.outTime ? fmtTime(r.outTime) : "",
      worked: hmm(minutes.worked), late: hmm(minutes.late), early: hmm(early), ot: hmm(minutes.ot), minutes,
    };
  });
}

/** Days worked (a half day is 0.5), absent, weekly offs, holidays and leave, as the sheets count them. `cl` is the leave whose code is CL. */
export function countDays(days: PerformanceDay[]) {
  const n = (s: string) => days.filter((d) => d.status === s).length;
  const halfAbsent = days.filter((d) => d.status === "HD" && !d.leave).length / 2;
  const sum = (f: (d: PerformanceDay) => boolean) => days.filter(f).reduce((t, d) => t + d.leave, 0);
  return { present: n("P") + n("HD") / 2, absent: n("A") + halfAbsent, weeklyOff: n("WO"), holiday: n("HLD"), leave: sum(() => true), cl: sum((d) => d.leaveCode === "CL") };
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
      return [{ box: true, cells: [num(0, i + 1), { col: 1, text: p.empCode, bold: true, align: "center" }, { col: 2, text: p.name.toUpperCase(), bold: true }, num(3, c.present), num(4, off), num(5, c.cl), num(6, c.leave - c.cl), num(7, c.present + off + c.leave, "center")] }];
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

/**
 * FORM-1 in the look of Monthly Performance: one boxed block per worker, every figure beside its own name.
 * The company asked for this in place of the printed register's stacked headings.
 */
export function wagesGrid(o: { company: string; address: string; year: number; month: number; rows: WagesRow[] }): Grid {
  // Six pairs of name and figure, then the space to sign in.
  const cols = [50, 72, 36, 30, 54, 42, 54, 42, 60, 42, 46, 118, 112];
  const sign = cols.length - 1;
  const title = (text: string): Row => ({ box: true, cells: [{ col: 0, span: cols.length, text, bold: true, align: "center" }] });
  const block = (r: WagesRow, i: number): Row[] => {
    const money = (x: number): [number | string, number] => [x || "", 0];
    const days = (x: number): [number | string, number] => [x || "", 1];
    const text = (x: string | null): [string, number] => [x ?? "", 0];
    const lines: [string, [number | string, number]][][] = [
      [["Join On", text(dmy(r.doj))], ["Work", days(r.work)], ["Rate", money(r.rate)], ["ESI", money(r.esiEmployee)], ["Total Amount", [r.gross, 0]], ["Bank", text(r.bankName)]],
      [["Birth Date", text(dmy(r.dob))], ["Off", days(r.off)], ["Basic + DA", money(r.basicRate)], ["PF", money(r.pfEmployee)], ["Total Deduction", [r.totalDeductions, 0]], ["Account No", text(r.accountNo)]],
      [["ESI No", text(r.esiIp)], ["Leave", days(r.leave)], ["OT Rate", money(r.otRate)], ["LWF", money(r.lwfEmployee)], ["Net Payable", [r.netPay, 0]], ["Mobile No", text(r.mobile)]],
      [["PF No", text(pfMember(r.pfNo))], ["Total", days(r.paidDays)], ["Wages", money(r.gross - r.otPay)], ["Advance", money(r.recovery)], ["Loan Balance", money(r.loanBalance)], ["Emp Id", text(r.deviceUserId)]],
      [["UAN", text(r.uan)], ["OT Min", money(r.otMinutes)], ["OT Amount", money(r.otPay)], ["Other", money(r.otherDeduction)], ["FPF / EPF", text(r.eps || r.pfEmployerEpf ? `${r.eps} / ${r.pfEmployerEpf}` : "")], ["Left Date", text(dmy(r.dol))]],
    ];
    return [
      { box: true, cells: [
        { col: 0, text: `Sr.No ${i + 1}`, bold: true }, { col: 1, text: r.empCode, bold: true }, { col: 2, span: 4, text: r.name.toUpperCase(), bold: true },
        { col: 6, span: 4, text: r.fatherName ? `S/O  ${r.fatherName.toUpperCase()}` : "", bold: true },
        { col: 10, span: 2, text: `Designation :-  ${(r.designation ?? "").toUpperCase()}`.trim(), bold: true }, { col: sign, text: "Signature", bold: true, align: "center" },
      ] },
      ...lines.map((pairs, n): Row => ({
        box: true, open: n < lines.length - 1 ? [sign] : [],
        cells: pairs.flatMap(([label, [v, decimals]], k): Cell[] => [
          { col: k * 2, text: label },
          { col: k * 2 + 1, text: v, bold: true, decimals, align: k === 0 || k === 5 ? "left" : "right" },
        ]),
      })),
      { box: true, cells: [] },
    ];
  };
  return {
    name: "Wages Register", landscape: true, cols, rowHeight: 10.4, fontSize: 7.4, font: "Calibri", scale: 0.67, margin: { top: 16, bottom: 14 },
    header: [
      title(`Company Name:${o.company.toUpperCase()}`), ...(o.address ? [title(o.address.toUpperCase())] : []),
      title("FORM - 1 (Under Payment of Wages Act)"),
      title(`Payment of Salary/Wages Register for the month of ${monthName(o.year, o.month).replace(" ", ", ")}`),
    ],
    blocks: o.rows.map(block),
  };
}
