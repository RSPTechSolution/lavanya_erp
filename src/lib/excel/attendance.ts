import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { employeeScope } from "@/lib/access";
import { isMonthLocked } from "@/lib/payroll/lock";
import { writeTypedDay } from "@/lib/attendance/typedDay";
import { DEFAULT_SHIFT } from "@/lib/attendance/rebuild";
import type { SessionUser } from "@/lib/session";
import { ATTENDANCE_COLUMNS, cellText, headerIndex, isExampleCode, sheetByName, type ImportRow } from "./employees";

const pad = (n: number) => String(n).padStart(2, "0");

function validDay(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** A sheet date as "YYYY-MM-DD". Text is YYYY-MM-DD or day first (DD-MM-YYYY, DD/MM/YYYY), never month first. Null when not a real day. */
export function parseSheetDate(v: ExcelJS.CellValue): string | null {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : validDay(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  if (v && typeof v === "object" && "result" in v) return parseSheetDate((v as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue);
  if (typeof v !== "string") return null;
  const s = v.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return validDay(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);
  if (m) return validDay(+m[3], +m[2], +m[1]);
  return null;
}

/** A sheet time as "HH:MM"; "" for a blank cell; null when not a time. Accepts Excel times, whole hours, day fractions, H:MM[:SS] and AM/PM, and 9.05 typed as text. */
export function parseSheetTime(v: ExcelJS.CellValue): string | null {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return isNaN(v.getTime()) ? null : `${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}`;
  if (typeof v === "object" && "result" in v) return parseSheetTime((v as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue);
  if (typeof v === "number") {
    if (Number.isInteger(v)) return v >= 0 && v <= 23 ? `${pad(v)}:00` : null;
    if (v > 0 && v < 1) {
      const mins = Math.round(v * 24 * 60) % (24 * 60);
      return `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;
    }
    return null;
  }
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s) return "";
  if (/^\d{1,2}$/.test(s)) return parseSheetTime(Number(s));
  const m = /^(\d{1,2})[:.](\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?$/.exec(s);
  if (!m) return null;
  let h = +m[1];
  const min = +m[2];
  if (min > 59 || (m[3] && +m[3] > 59)) return null;
  if (m[4]) {
    if (h < 1 || h > 12) return null;
    const pm = m[4].toUpperCase() === "PM";
    h = (h % 12) + (pm ? 12 : 0);
  } else if (h > 23) return null;
  return `${pad(h)}:${pad(min)}`;
}

export type AttendanceRow = { row: number; empCode: string; date: string; inT: string; outT: string };
type RowError = { row: number; message: string };

/** Read the workbook's "Attendance" sheet. `present` is false when there is none. EXAMPLE lines and empty lines are skipped. */
export async function parseAttendanceSheet(buf: Buffer): Promise<{ rows: AttendanceRow[]; errors: RowError[]; present: boolean }> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    return { rows: [], errors: [], present: false };
  }
  const ws = sheetByName(wb, "Attendance");
  if (!ws) return { rows: [], errors: [], present: false };
  const rows: AttendanceRow[] = [];
  const errors: RowError[] = [];
  const col = headerIndex(ws, ATTENDANCE_COLUMNS);
  const missing = (["EmpCode", "Date"] as const).filter((c) => !col.has(c));
  if (missing.length) return { rows, errors: [{ row: 1, message: `The Attendance sheet's header row has no ${missing.join(" or ")} column.` }], present: true };
  const at = (r: ExcelJS.Row, c: (typeof ATTENDANCE_COLUMNS)[number]): ExcelJS.CellValue => (col.has(c) ? r.getCell(col.get(c)!).value : null);
  ws.eachRow((r, n) => {
    if (n === 1) return;
    const raw = ATTENDANCE_COLUMNS.map((c) => cellText(at(r, c)));
    if (raw.every((t) => !t)) return;
    const empCode = raw[0];
    if (isExampleCode(empCode)) return;
    if (!empCode) return void errors.push({ row: n, message: "EmpCode is empty" });
    const date = parseSheetDate(at(r, "Date"));
    if (!date) return void errors.push({ row: n, message: raw[1] ? `Date must look like 05-12-2026 or 2026-12-05 (got "${raw[1]}")` : "Date is empty" });
    const inT = parseSheetTime(at(r, "In"));
    if (inT === null) return void errors.push({ row: n, message: `In must be a time like 09:00 or 9:00 AM (got "${raw[2]}")` });
    const outT = parseSheetTime(at(r, "Out"));
    if (outT === null) return void errors.push({ row: n, message: `Out must be a time like 17:30 or 5:30 PM (got "${raw[3]}")` });
    rows.push({ row: n, empCode, date, inT, outT });
  });
  return { rows, errors, present: true };
}

type Person = { id: number; shift: { start: string; end: string } | null };

/**
 * Check every line on the importer's side without writing anything. `incoming` are the Employees-sheet rows of the
 * same upload, not saved yet: their codes count as known, and their Shift column decides the night-shift check.
 */
export async function checkAttendance(
  rows: AttendanceRow[],
  user: Pick<SessionUser, "id" | "role">,
  incoming: Pick<ImportRow, "employee" | "shiftName" | "hasShift">[] = [],
): Promise<{ errors: RowError[]; todo: { employeeId: number; r: AttendanceRow }[] }> {
  const side = user.role === "HR" ? "HR" : "ADMIN";
  const codes = [...new Set(rows.map((r) => r.empCode))];
  const found =
    side === "HR"
      ? await prisma.hrEmployee.findMany({ where: { empCode: { in: codes } }, select: { id: true, empCode: true, shift: true } })
      : await prisma.employee.findMany({ where: { empCode: { in: codes }, ...employeeScope(user) }, select: { id: true, empCode: true, shift: true } });
  const byCode = new Map<string, Person>(found.map((p) => [p.empCode.toLowerCase(), p]));
  if (incoming.length) {
    const shifts = await prisma.shift.findMany();
    for (const r of incoming) {
      const key = r.employee.empCode.toLowerCase();
      const known = byCode.get(key);
      if (known && !r.hasShift) continue;
      const shift = r.shiftName ? (shifts.find((s) => s.name.toLowerCase() === r.shiftName!.toLowerCase()) ?? null) : null;
      byCode.set(key, { id: known?.id ?? -1, shift });
    }
  }
  const general = (await prisma.shift.findFirst({ where: { name: "General" } })) ?? DEFAULT_SHIFT;
  const locked = new Map<string, boolean>();
  const seen = new Map<string, number>();
  const errors: RowError[] = [];
  const todo: { employeeId: number; r: AttendanceRow }[] = [];

  for (const r of rows) {
    const p = byCode.get(r.empCode.toLowerCase());
    if (!p) { errors.push({ row: r.row, message: `No employee with code ${r.empCode}` }); continue; }
    const key = `${r.empCode.toLowerCase()}|${r.date}`;
    const first = seen.get(key);
    if (first !== undefined) { errors.push({ row: r.row, message: `${r.empCode} on ${r.date} appears twice (also row ${first})` }); continue; }
    seen.set(key, r.row);
    const shift = p.shift ?? general;
    const night = shift.end < shift.start;
    if (r.inT && r.outT && !night && r.outT <= r.inT) { errors.push({ row: r.row, message: "Out time must be after in time" }); continue; }
    const ym = r.date.slice(0, 7);
    if (!locked.has(ym)) locked.set(ym, await isMonthLocked(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), side));
    if (locked.get(ym)) { errors.push({ row: r.row, message: `${ym} is locked` }); continue; }
    todo.push({ employeeId: p.id, r });
  }
  return { errors, todo };
}

/**
 * Write each line as a typed day on the importer's side (HR: the HR register; admin: the main one).
 * Every line is checked first; if any is refused nothing is written.
 */
export async function applyAttendanceImport(rows: AttendanceRow[], user: Pick<SessionUser, "id" | "role">): Promise<{ errors?: RowError[]; days?: number }> {
  const side = user.role === "HR" ? "HR" : "ADMIN";
  const { errors, todo } = await checkAttendance(rows, user);
  if (errors.length) return { errors };
  for (const { employeeId, r } of todo) await writeTypedDay({ side, employeeId, date: r.date, inT: r.inT, outT: r.outT, userId: user.id });
  return { days: todo.length };
}
