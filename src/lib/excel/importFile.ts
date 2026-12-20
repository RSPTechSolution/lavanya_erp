import ExcelJS from "exceljs";
import type { SessionUser } from "@/lib/session";
import { parseEmployeeWorkbook, sheetByName } from "./employees";
import { applyEmployeeImport } from "./applyImport";
import { parseAttendanceSheet, applyAttendanceImport, checkAttendance } from "./attendance";

export type ImportError = { row: number; message: string; sheet?: "Employees" | "Attendance" };
/** employeesSaved is set whenever the Employees sheet was written, so the caller can audit it even if attendance then failed. */
export type ImportState = { errors?: ImportError[]; ok?: string; employeesSaved?: { created: number; updated: number } } | undefined;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const monthName = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

/**
 * One upload: the Employees sheet, then the Attendance sheet. Both sheets are checked before anything is written
 * (attendance lines may name people new in this same file); then the employees are saved, then the attendance.
 */
export async function importWorkbook(buf: Buffer, user: Pick<SessionUser, "id" | "role">): Promise<NonNullable<ImportState>> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    return { errors: [{ row: 0, message: "This file is not a readable .xlsx workbook." }] };
  }
  // A file with only an Attendance sheet carries no employees: don't read that sheet as one.
  const hasEmployees = !!sheetByName(wb, "Employees") || !sheetByName(wb, "Attendance");
  const emp = hasEmployees ? await parseEmployeeWorkbook(buf) : { rows: [], errors: [] };
  const att = await parseAttendanceSheet(buf);
  const parseErrors: ImportError[] = [
    ...emp.errors.map((e) => ({ ...e, sheet: "Employees" as const })),
    ...att.errors.map((e) => ({ ...e, sheet: "Attendance" as const })),
  ];
  if (parseErrors.length) return { errors: parseErrors };
  if (!emp.rows.length && !att.rows.length) return { errors: [{ row: 0, message: "Nothing to import: the file has only the example rows or is empty." }] };

  if (att.rows.length) {
    const pre = await checkAttendance(att.rows, user, emp.rows);
    if (pre.errors.length) return { errors: pre.errors.map((e) => ({ ...e, sheet: "Attendance" as const })) };
  }

  const parts: string[] = [];
  let employeesSaved: { created: number; updated: number } | undefined;
  let from = "";
  if (emp.rows.length) {
    const r = await applyEmployeeImport(emp.rows, user);
    if (r.errors) return { errors: r.errors.map((e) => ({ ...e, sheet: "Employees" as const })) };
    employeesSaved = { created: r.created ?? 0, updated: r.updated ?? 0 };
    parts.push(`${plural(emp.rows.length, "employee")} (${r.created} new, ${r.updated} updated)`);
    if (r.salaryMonths?.length) from = ` Salaries apply from ${r.salaryMonths.map(monthName).join(", ")}.`;
  }
  if (att.rows.length) {
    const r = await applyAttendanceImport(att.rows, user);
    if (r.errors) {
      const saved = emp.rows.length ? [{ row: 0, message: "Employees were saved; fix these attendance rows and upload again." }] : [];
      return { errors: [...saved, ...r.errors.map((e) => ({ ...e, sheet: "Attendance" as const }))], employeesSaved };
    }
    parts.push(plural(r.days ?? 0, "attendance day"));
  }
  return { ok: `Imported ${parts.join(" and ")}.${from}`, employeesSaved };
}
