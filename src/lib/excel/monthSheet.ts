import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { employeeScope } from "@/lib/access";
import type { SessionUser } from "@/lib/session";
import { getSettingsMap } from "@/lib/settings";
import { isMonthLocked } from "@/lib/payroll/lock";
import { getHrAttendanceDays } from "@/lib/hr/attendance";
import { DEFAULT_SHIFT } from "@/lib/attendance/rebuild";
import { monthDates } from "@/lib/attendance/summary";
import { writeTypedDays } from "@/lib/attendance/typedDay";
import { loadPeople } from "@/lib/reports/companyData";
import { fmtTime, monthName, ymd } from "@/lib/format";
import { t, type Lang } from "@/i18n";
import { cellText, isExampleCode, sheetByName } from "./employees";
import { parseSheetTime } from "./attendance";

// A month of in/out times on one sheet: an IN and an OUT line per worker, a column per day.

type U = Pick<SessionUser, "id" | "role">;
type RowError = { row: number; message: string };
export type MonthImport = { errors?: RowError[]; month?: string; days?: number; people?: number };

const SHEET = "In-Out";
const HEAD = ["EmpCode", "Name", "IN/OUT"];
const FIRST_DAY = HEAD.length + 1; // column of day 1
const pad = (n: number) => String(n).padStart(2, "0");

/** The times on file as "<employee id>|<date>". Read from the days themselves: reports leave out days before joining. */
async function timesOnFile(user: Pick<SessionUser, "role">, ids: number[], dates: string[]) {
  const from = dates[0], to = dates[dates.length - 1];
  const days = user.role === "HR"
    ? (await getHrAttendanceDays(await prisma.hrEmployee.findMany({ where: { id: { in: ids } }, select: { id: true, sourceEmployeeId: true } }), { from, to })).map((d) => ({ ...d, employeeId: d.hrEmployeeId }))
    : await prisma.attendanceDay.findMany({ where: { employeeId: { in: ids }, date: { gte: from, lte: to } } });
  return new Map(days.map((d) => [`${d.employeeId}|${d.date}`, { in: d.inTime ? fmtTime(d.inTime) : "", out: d.outTime ? fmtTime(d.outTime) : "" }]));
}

/** The month's sheet, with everyone employed in it and the times already on file. */
export async function buildMonthSheet(user: Pick<SessionUser, "role">, year: number, month: number, lang: Lang): Promise<Buffer> {
  const dates = monthDates(year, month);
  const people = await loadPeople(user, year, month);
  const onFile = await timesOnFile(user, [...people.keys()], dates);
  const workers = [...people].map(([id, p]) => ({ code: p.empCode, name: p.name, times: dates.map((d) => onFile.get(`${id}|${d}`)) }));
  return writeSheet(year, month, lang, workers, await daysOff(dates));
}

/** The same sheet with two made-up workers filled in, to show what to type. Their EXAMPLE codes are skipped on import. */
export async function buildSampleSheet(year: number, month: number, lang: Lang): Promise<Buffer> {
  const dates = monthDates(year, month);
  const off = await daysOff(dates);
  const worker = (code: string, name: string, k: number): Worker => ({
    code, name, times: dates.map((_, i) => (off[i] ? undefined : { in: `09:0${(i + k) % 10}`, out: `17:3${(i + k) % 10}` })),
  });
  return writeSheet(year, month, lang, [worker("EXAMPLE-001", "Ram Kumar", 1), worker("EXAMPLE-002", "Shyam Lal", 4)], off);
}

type Worker = { code: string; name: string; times: ({ in: string; out: string } | undefined)[] };

/** Which dates are the weekly off or a holiday. */
async function daysOff(dates: string[]): Promise<boolean[]> {
  const [settings, hol] = await Promise.all([getSettingsMap(), prisma.holiday.findMany({ where: { date: { gte: dates[0], lte: dates[dates.length - 1] } } })]);
  const weeklyOff = Number(settings["attendance.weeklyOff"] ?? 0);
  const holidays = new Set(hol.map((h) => h.date));
  return dates.map((d) => holidays.has(d) || new Date(`${d}T00:00:00`).getDay() === weeklyOff);
}

async function writeSheet(year: number, month: number, lang: Lang, workers: Worker[], off: boolean[]): Promise<Buffer> {
  const dates = monthDates(year, month);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(SHEET, {
    views: [{ state: "frozen", xSplit: HEAD.length, ySplit: 2 }],
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:2" },
  });
  const columns = HEAD.length + dates.length;
  for (let c = 1; c <= columns; c++) {
    ws.getColumn(c).width = c === 1 ? 12 : c === 2 ? 24 : c === 3 ? 8 : 7;
    ws.getColumn(c).numFmt = "@"; // text, so 9:02 stays 9:02 in every Excel
  }
  ws.addRow(["Month", `${pad(month)}-${year}`, "", t(lang, "att.sheetHint")]);
  ws.addRow([...HEAD, ...dates.map((d) => d.slice(8))]);
  ws.getRow(1).font = { bold: true };
  ws.getRow(2).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(2).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1C2620" } };
  for (const p of workers) for (const kind of ["IN", "OUT"] as const) {
    ws.addRow([p.code, p.name.toUpperCase(), kind, ...p.times.map((x) => x?.[kind === "IN" ? "in" : "out"] || null)]);
  }
  const line = { style: "thin" as const, color: { argb: "FFBFC5C1" } }, edge = { style: "thin" as const, color: { argb: "FF1C2620" } };
  for (let r = 2; r <= ws.rowCount; r++) for (let c = 1; c <= columns; c++) {
    const x = ws.getRow(r).getCell(c);
    x.numFmt = "@";
    // A darker line under each worker's pair.
    x.border = { left: line, right: line, top: line, bottom: r % 2 === 0 ? edge : line };
    if (c > 2) x.alignment = { horizontal: "center" };
    if (r > 2 && c >= FIRST_DAY && off[c - FIRST_DAY]) x.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE4E7E5" } };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** "12-2026", "2026-12" or a date cell. */
function readMonth(v: ExcelJS.CellValue): { year: number; month: number } | null {
  if (v instanceof Date) return { year: v.getUTCFullYear(), month: v.getUTCMonth() + 1 };
  const s = cellText(v);
  const m = /^(\d{1,2})[-/.](\d{4})$/.exec(s), y = /^(\d{4})[-/.](\d{1,2})$/.exec(s);
  const r = m ? { year: +m[2], month: +m[1] } : y ? { year: +y[1], month: +y[2] } : null;
  return r && r.month >= 1 && r.month <= 12 ? r : null;
}

type Line = { row: number; code: string; times: Map<number, string> };

/**
 * Save a filled month sheet on the importer's side. An empty cell keeps what is on file, and a day whose times
 * are unchanged is not written. Everything is checked first; with any problem nothing is saved.
 */
export async function importMonthSheet(buf: Buffer, user: U, today = ymd(new Date())): Promise<MonthImport> {
  const fail = (message: string, row = 0): MonthImport => ({ errors: [{ row, message }] });
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    return fail("This file is not a readable .xlsx workbook.");
  }
  const ws = sheetByName(wb, SHEET);
  const head = ws?.getRow(2);
  if (!ws || !head || HEAD.some((h, i) => cellText(head.getCell(i + 1).value).toLowerCase() !== h.toLowerCase())) return fail("This is not the in/out sheet. Download the sheet from this page, fill it in and upload it.");
  const ym = readMonth(ws.getCell("B1").value);
  if (!ym) return fail("The month in cell B1 must look like 12-2026.", 1);
  const { year, month } = ym;
  const key = `${year}-${pad(month)}`;
  const side = user.role === "HR" ? "HR" : "ADMIN";
  if (await isMonthLocked(year, month, side)) return fail(`${monthName(year, month)} is locked. Unlock it first.`);

  const dates = monthDates(year, month);
  const errors: RowError[] = [];
  const lines: Record<"IN" | "OUT", Map<string, Line>> = { IN: new Map(), OUT: new Map() };
  const dayAt = new Map<number, number>();
  head.eachCell((cell, c) => { const n = Number(cellText(cell.value)); if (c >= FIRST_DAY && Number.isInteger(n) && n >= 1 && n <= 31) dayAt.set(c, n); });

  ws.eachRow((r, n) => {
    if (n <= 2) return;
    const times = new Map<number, string>();
    const code = cellText(r.getCell(1).value);
    if (isExampleCode(code)) return;
    for (const [c, day] of dayAt) {
      const v = r.getCell(c).value;
      const time = parseSheetTime(v);
      if (time === "") continue;
      if (time === null) errors.push({ row: n, message: `${code}, day ${pad(day)}: the time must look like 09:02 (got "${cellText(v)}")` });
      else if (day > dates.length) errors.push({ row: n, message: `${code}, day ${pad(day)}: ${monthName(year, month)} has only ${dates.length} days` });
      else if (dates[day - 1] > today) errors.push({ row: n, message: `${code}, day ${pad(day)}: this day has not come yet` });
      else times.set(day, time);
    }
    if (!times.size) return;
    if (!code) return void errors.push({ row: n, message: "EmpCode is empty" });
    const kind = cellText(r.getCell(3).value).toUpperCase();
    if (kind !== "IN" && kind !== "OUT") return void errors.push({ row: n, message: `${code}: the third column must say IN or OUT` });
    const first = lines[kind].get(code.toLowerCase());
    if (first) return void errors.push({ row: n, message: `${code} ${kind} appears twice (also row ${first.row})` });
    lines[kind].set(code.toLowerCase(), { row: n, code, times });
  });

  const typed = new Map([...lines.IN, ...lines.OUT]); // by lower-case code
  const codes = [...new Set([...typed.values()].map((l) => l.code))];
  const found = side === "HR"
    ? await prisma.hrEmployee.findMany({ where: { empCode: { in: codes } }, include: { shift: true } })
    : await prisma.employee.findMany({ where: { empCode: { in: codes }, ...employeeScope(user) }, include: { shift: true } });
  const byCode = new Map(found.map((p) => [p.empCode.toLowerCase(), p]));
  const onFile = await timesOnFile(user, found.map((p) => p.id), dates);
  const general = (await prisma.shift.findFirst({ where: { name: "General" } })) ?? DEFAULT_SHIFT;

  const todo: { employeeId: number; shift: { start: string; end: string }; days: { date: string; inT: string; outT: string }[] }[] = [];
  for (const [k, l] of typed) {
    const p = byCode.get(k);
    if (!p) { errors.push({ row: l.row, message: `No employee with code ${l.code}` }); continue; }
    const ins = lines.IN.get(k), outs = lines.OUT.get(k), shift = p.shift ?? general;
    const days: (typeof todo)[number]["days"] = [];
    for (const day of new Set([...(ins?.times.keys() ?? []), ...(outs?.times.keys() ?? [])])) {
      const was = onFile.get(`${p.id}|${dates[day - 1]}`);
      const inT = ins?.times.get(day) ?? was?.in ?? "", outT = outs?.times.get(day) ?? was?.out ?? "";
      if (inT === (was?.in ?? "") && outT === (was?.out ?? "")) continue;
      if (inT && outT && shift.end >= shift.start && outT <= inT) { errors.push({ row: (outs ?? l).row, message: `${l.code}, day ${pad(day)}: Out time must be after in time` }); continue; }
      days.push({ date: dates[day - 1], inT, outT });
    }
    if (days.length) todo.push({ employeeId: p.id, shift, days });
  }
  if (errors.length) return { errors: errors.sort((x, y) => x.row - y.row) };
  for (const x of todo) await writeTypedDays({ side, employeeId: x.employeeId, shift: x.shift, days: x.days, userId: user.id });
  return { month: key, days: todo.reduce((n, x) => n + x.days.length, 0), people: todo.length };
}
