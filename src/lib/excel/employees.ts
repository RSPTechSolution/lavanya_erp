import ExcelJS from "exceljs";
import { employeeSchema, type EmployeeInput } from "@/lib/validation/employee";

/** Columns of the Employees sheet, in template order. Files are read by header name, so any order works. */
export const EMPLOYEE_COLUMNS = [
  "EmpCode", "Name", "eSSL ID", "FatherName", "DOB", "Gender", "DOJ", "Department", "Designation", "Mobile", "Address",
  "BankName", "AccountNo", "IFSC", "PAN", "Aadhaar", "UAN", "PFNo", "ESIIP",
  "PFESICovered", "PFApplicable", "ESIApplicable", "Shift",
  "Basic", "DA", "HRA", "Conveyance", "OtherAllowance", "OT Rate", "Salary From", "Slip Language",
] as const;

type Col = (typeof EMPLOYEE_COLUMNS)[number];
export type SalaryCols = { basic: number; da: number; hra: number; conveyance: number; otherAllowance: number };
export type ImportRow = {
  row: number;
  employee: EmployeeInput;
  salary: SalaryCols | null;
  shiftName: string | null;
  /** Rupees per OT hour; null = keep the current rate. */
  otRate: number | null;
  /** "2026-12": the month the salary starts; null = the current month. */
  salaryFrom: string | null;
  /** The employee fields whose column is in the file. An update writes only these: a column the file lacks is left alone. */
  fields: (keyof EmployeeInput)[];
  /** Whether the file has a Shift column (an update without one keeps the shift). */
  hasShift: boolean;
};
export type ExportEmployee = Partial<Record<string, unknown>> & {
  empCode: string;
  name: string;
  salary?: (SalaryCols & { otRatePerHour?: number; effectiveFrom?: Date }) | null;
  shiftName?: string | null;
};

/** Old header names still read, so files exported before the rename keep importing. */
const ALIASES: Record<string, Col> = { deviceuserid: "eSSL ID", otrate: "OT Rate", salaryfrom: "Salary From", sliplanguage: "Slip Language" };
const norm = (h: string) => h.trim().toLowerCase().replace(/\s+/g, " ");

const FIELD: Partial<Record<Col, string>> = {
  EmpCode: "empCode", Name: "name", FatherName: "fatherName", DOB: "dob", Gender: "gender", DOJ: "doj",
  Department: "department", Designation: "designation", Mobile: "mobile", Address: "address", BankName: "bankName",
  AccountNo: "accountNo", IFSC: "ifsc", PAN: "pan", Aadhaar: "aadhaar", UAN: "uan", PFNo: "pfNo", ESIIP: "esiIp",
  PFESICovered: "pfEsiCovered", PFApplicable: "pfApplicable", ESIApplicable: "esiApplicable", "eSSL ID": "deviceUserId",
  "Slip Language": "slipLanguage",
};
const FLAGS: Col[] = ["PFESICovered", "PFApplicable", "ESIApplicable"];
const DATES: Col[] = ["DOB", "DOJ"];

/** Template example rows ("EXAMPLE-001") are never imported. */
export function isExampleCode(code: string): boolean {
  return /^example/i.test(code.trim());
}

export function cellText(v: ExcelJS.CellValue): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("text" in v && v.text != null) return String(v.text);
    if ("result" in v && v.result != null) return String(v.result);
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
  }
  return String(v).trim();
}

/** Map each wanted column to its position in the header row (by name, aliases allowed). Missing = undefined. */
export function headerIndex<C extends string>(ws: ExcelJS.Worksheet, columns: readonly C[], aliases: Record<string, C> = {}): Map<C, number> {
  const byName = new Map(columns.map((c) => [norm(c), c] as const));
  const out = new Map<C, number>();
  ws.getRow(1).eachCell({ includeEmpty: false }, (cell, i) => {
    const h = norm(cellText(cell.value));
    const c = byName.get(h) ?? aliases[h.replace(/ /g, "")] ?? aliases[h];
    if (c && !out.has(c)) out.set(c, i);
  });
  return out;
}

export function sheetByName(wb: ExcelJS.Workbook, name: string): ExcelJS.Worksheet | undefined {
  return wb.worksheets.find((w) => norm(w.name) === norm(name));
}

export async function parseEmployeeWorkbook(buf: Buffer): Promise<{ rows: ImportRow[]; errors: { row: number; message: string }[] }> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    return { rows: [], errors: [{ row: 0, message: "This file is not a readable .xlsx workbook." }] };
  }
  const ws = sheetByName(wb, "Employees") ?? wb.worksheets[0];
  const errors: { row: number; message: string }[] = [];
  const rows: ImportRow[] = [];
  if (!ws) return { rows, errors: [{ row: 0, message: "The workbook has no sheets." }] };
  const at = headerIndex(ws, EMPLOYEE_COLUMNS, ALIASES);
  const missing = (["EmpCode", "Name"] as Col[]).filter((c) => !at.has(c));
  if (missing.length) {
    return { rows, errors: [{ row: 1, message: `The header row has no ${missing.join(" or ")} column. Download the template and paste your data into it.` }] };
  }
  const fields = EMPLOYEE_COLUMNS.filter((c) => at.has(c) && FIELD[c]).map((c) => FIELD[c] as keyof EmployeeInput);
  const seen = new Map<string, number>();
  ws.eachRow((r, n) => {
    if (n === 1) return;
    const raw = {} as Record<Col, string>;
    for (const c of EMPLOYEE_COLUMNS) raw[c] = at.has(c) ? cellText(r.getCell(at.get(c)!).value) : "";
    if (Object.values(raw).every((v) => v === "")) return;
    if (isExampleCode(raw.EmpCode)) return;
    const obj: Record<string, unknown> = {};
    for (const c of EMPLOYEE_COLUMNS) {
      const f = FIELD[c];
      if (!f) continue;
      let v: unknown = raw[c];
      if (FLAGS.includes(c)) v = raw[c] === "" ? "true" : /^y(es)?$/i.test(raw[c]) ? "true" : "false";
      if (DATES.includes(c) && raw[c] === "") v = null;
      obj[f] = v;
    }
    obj.active = "true";
    const parsed = employeeSchema.safeParse(obj);
    if (!parsed.success) {
      const i = parsed.error.issues[0];
      errors.push({ row: n, message: `${String(i.path[0])}: ${i.message}` });
      return;
    }
    const prev = seen.get(parsed.data.empCode);
    if (prev) {
      errors.push({ row: n, message: `EmpCode ${parsed.data.empCode} appears twice in this file (also row ${prev})` });
      return;
    }
    seen.set(parsed.data.empCode, n);
    const num = (c: Col) => {
      const x = Number(raw[c] || 0);
      return isNaN(x) ? NaN : x;
    };
    const salCols: Col[] = ["Basic", "DA", "HRA", "Conveyance", "OtherAllowance"];
    const hasSalary = salCols.some((c) => raw[c] !== "");
    if (hasSalary && salCols.some((c) => isNaN(num(c)) || num(c) < 0)) {
      errors.push({ row: n, message: "Salary columns must be numbers (no ₹ sign or commas)" });
      return;
    }
    let otRate: number | null = null;
    if (raw["OT Rate"] !== "") {
      otRate = Number(raw["OT Rate"]);
      if (isNaN(otRate) || otRate < 0) {
        errors.push({ row: n, message: "OT Rate must be a number (rupees per OT hour), 0 or more" });
        return;
      }
    }
    // Excel turns a typed "2026-12" into a date; the cell then reads "2026-12-01", and the month is what counts.
    const sf = raw["Salary From"];
    const salaryFrom = /^\d{4}-\d{2}-\d{2}$/.test(sf) ? sf.slice(0, 7) : sf || null;
    if (salaryFrom && !/^\d{4}-(0[1-9]|1[0-2])$/.test(salaryFrom)) {
      errors.push({ row: n, message: `Salary From must look like 2026-12 (got "${salaryFrom}")` });
      return;
    }
    rows.push({
      row: n,
      employee: parsed.data,
      salary: hasSalary ? { basic: num("Basic"), da: num("DA"), hra: num("HRA"), conveyance: num("Conveyance"), otherAllowance: num("OtherAllowance") } : null,
      shiftName: raw.Shift || null,
      otRate,
      salaryFrom,
      fields,
      hasShift: at.has("Shift"),
    });
  });
  return { rows, errors };
}

/** Columns of the Attendance sheet: one line is one person's one day. */
export const ATTENDANCE_COLUMNS = ["EmpCode", "Date", "In", "Out"] as const;

const NOTES: Record<Col, string> = {
  EmpCode: "Required. The employee's code, e.g. LI001. A code already in the app updates that employee; a new one adds an employee. Rows starting with EXAMPLE are never imported.",
  Name: "Required. Full name.",
  "eSSL ID": "The user ID this person has on the eSSL attendance machine (often a number like 101). Leave empty if not on the machine yet.",
  FatherName: "Father's (or husband's) name.",
  DOB: "Date of birth, like 1990-05-21.",
  Gender: "Male, Female or Other.",
  DOJ: "Date of joining, like 2024-04-01.",
  Department: "e.g. Production.",
  Designation: "e.g. Worker, Helper, Operator.",
  Mobile: "10-digit mobile number.",
  Address: "Home address.",
  BankName: "e.g. Punjab National Bank.",
  AccountNo: "Bank account number.",
  IFSC: "11 characters, like PUNB0123400.",
  PAN: "10 characters, like ABCPK1234L.",
  Aadhaar: "12 digits.",
  UAN: "12-digit PF UAN, if any.",
  PFNo: "PF member number, if any.",
  ESIIP: "10-digit ESI IP number, if any.",
  PFESICovered: "Y or N. Is this person covered by PF/ESI? (Empty = Y)",
  PFApplicable: "Y or N. Deduct PF? (Empty = Y)",
  ESIApplicable: "Y or N. Deduct ESI? (Empty = Y)",
  Shift: "Shift name exactly as on the Shifts page, e.g. General. Empty = General.",
  Basic: "Monthly basic in rupees, no ₹ or commas.",
  DA: "Monthly DA in rupees.",
  HRA: "Monthly HRA in rupees.",
  Conveyance: "Monthly conveyance in rupees.",
  OtherAllowance: "Any other fixed monthly allowance in rupees.",
  "OT Rate": "Rupees paid per overtime hour. Empty = keep the current rate.",
  "Salary From": "Month the salary above starts, like 2026-12. Empty = this month.",
  "Slip Language": "Language of this worker's salary slip: EN, HI or PA. Empty = the company default.\n\nवेतन पर्ची की भाषा: EN, HI या PA। खाली = कंपनी की डिफ़ॉल्ट भाषा।\n\nਤਨਖਾਹ ਪਰਚੀ ਦੀ ਭਾਸ਼ਾ: EN, HI ਜਾਂ PA। ਖਾਲੀ = ਕੰਪਨੀ ਦੀ ਡਿਫ਼ਾਲਟ ਭਾਸ਼ਾ।",
};
const ATT_NOTES: Record<(typeof ATTENDANCE_COLUMNS)[number], string> = {
  EmpCode: "The employee's code, as on the Employees sheet or in the app.",
  Date: "The day, like 05-12-2026 (day first) or 2026-12-05.",
  In: "Time in, like 09:00 or 9:00 AM.",
  Out: "Time out, like 17:30 or 5:30 PM. For a night shift, the next morning's time (e.g. 06:00).",
};
const EXAMPLE: Record<Col, string | number> = {
  EmpCode: "EXAMPLE-001", Name: "Ram Kumar", "eSSL ID": "101", FatherName: "Shyam Lal", DOB: "1990-05-21", Gender: "Male", DOJ: "2024-04-01",
  Department: "Production", Designation: "Worker", Mobile: "9876543210", Address: "Basti Sheikh, Jalandhar", BankName: "Punjab National Bank",
  AccountNo: "0123456789012345", IFSC: "PUNB0123400", PAN: "ABCPK1234L", Aadhaar: "234567890123", UAN: "100123456789", PFNo: "PBJAL00452170000001",
  ESIIP: "1312345678", PFESICovered: "Y", PFApplicable: "Y", ESIApplicable: "Y", Shift: "General",
  Basic: 12000, DA: 0, HRA: 1200, Conveyance: 800, OtherAllowance: 0, "OT Rate": 115, "Salary From": "", "Slip Language": "HI",
};

function styleHeader(ws: ExcelJS.Worksheet) {
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1C2620" } };
  ws.views = [{ state: "frozen", ySplit: 1 }];
}
function styleExample(ws: ExcelJS.Worksheet) {
  ws.getRow(2).font = { italic: true, color: { argb: "FF8A8F8C" } };
}

/**
 * The employee workbook: an Employees sheet and an Attendance sheet. With `example`, each sheet's row 2 is an
 * EXAMPLE-001 row showing what to type (skipped on import). Every header carries a note saying what goes in it.
 */
export async function buildEmployeeWorkbook(employees: ExportEmployee[], opts: { example?: boolean } = {}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Employees");
  ws.addRow([...EMPLOYEE_COLUMNS]);
  styleHeader(ws);
  EMPLOYEE_COLUMNS.forEach((c, i) => (ws.getRow(1).getCell(i + 1).note = NOTES[c]));
  const pad = (n: number) => String(n).padStart(2, "0");
  const yn = (v: unknown) => (v === false ? "N" : "Y");
  const d = (v: unknown) => (v ? new Date(v as string).toISOString().slice(0, 10) : "");
  if (opts.example) {
    ws.addRow(EMPLOYEE_COLUMNS.map((c) => EXAMPLE[c]));
    styleExample(ws);
  }
  for (const e of employees) {
    const rec: Record<string, unknown> = {};
    for (const c of EMPLOYEE_COLUMNS) {
      const f = FIELD[c];
      if (f) rec[c] = FLAGS.includes(c) ? yn(e[f]) : DATES.includes(c) ? d(e[f]) : (e[f] ?? "");
    }
    rec.Shift = e.shiftName ?? "";
    rec["Slip Language"] = typeof e.slipLanguage === "string" ? e.slipLanguage.toUpperCase() : "";
    if (e.salary) {
      rec.Basic = e.salary.basic; rec.DA = e.salary.da; rec.HRA = e.salary.hra; rec.Conveyance = e.salary.conveyance; rec.OtherAllowance = e.salary.otherAllowance;
      rec["OT Rate"] = e.salary.otRatePerHour ?? "";
      // Salary From stays empty: an edited export re-imported starts the change this month instead of rewriting history.
    }
    ws.addRow(EMPLOYEE_COLUMNS.map((c) => rec[c] ?? ""));
  }
  ws.columns.forEach((c) => (c.width = 16));
  // Text format keeps long numbers (UAN, Aadhaar, account) from turning into 1.00123E+11, and "2026-12" from turning into a date.
  for (const c of ["AccountNo", "Aadhaar", "UAN", "ESIIP", "Mobile", "EmpCode", "eSSL ID", "Salary From"] as Col[]) ws.getColumn(EMPLOYEE_COLUMNS.indexOf(c) + 1).numFmt = "@";

  const att = wb.addWorksheet("Attendance");
  att.addRow([...ATTENDANCE_COLUMNS]);
  styleHeader(att);
  ATTENDANCE_COLUMNS.forEach((c, i) => (att.getRow(1).getCell(i + 1).note = ATT_NOTES[c]));
  if (opts.example) {
    const t = new Date();
    att.addRow(["EXAMPLE-001", `${pad(t.getDate())}-${pad(t.getMonth() + 1)}-${t.getFullYear()}`, "09:00", "17:30"]);
    styleExample(att);
  }
  att.columns.forEach((c) => (c.width = 16));
  // Text, so 05-12-2026 is not read month-first by Excel set to US dates.
  att.getColumn(1).numFmt = "@";
  att.getColumn(2).numFmt = "@";
  return Buffer.from(await wb.xlsx.writeBuffer());
}
