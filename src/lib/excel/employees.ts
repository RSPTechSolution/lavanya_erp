import ExcelJS from "exceljs";
import { employeeSchema, type EmployeeInput } from "@/lib/validation/employee";

export const EMPLOYEE_COLUMNS = [
  "EmpCode", "Name", "FatherName", "DOB", "Gender", "DOJ", "Department", "Designation", "Mobile", "Address",
  "BankName", "AccountNo", "IFSC", "PAN", "Aadhaar", "UAN", "PFNo", "ESIIP",
  "PFESICovered", "PFApplicable", "ESIApplicable", "DeviceUserId", "Shift",
  "Basic", "DA", "HRA", "Conveyance", "OtherAllowance",
] as const;

type Col = (typeof EMPLOYEE_COLUMNS)[number];
export type SalaryCols = { basic: number; da: number; hra: number; conveyance: number; otherAllowance: number };
export type ImportRow = { row: number; employee: EmployeeInput; salary: SalaryCols | null; shiftName: string | null };
export type ExportEmployee = Partial<Record<string, unknown>> & { empCode: string; name: string; salary?: SalaryCols | null; shiftName?: string | null };

const FIELD: Partial<Record<Col, string>> = {
  EmpCode: "empCode", Name: "name", FatherName: "fatherName", DOB: "dob", Gender: "gender", DOJ: "doj",
  Department: "department", Designation: "designation", Mobile: "mobile", Address: "address", BankName: "bankName",
  AccountNo: "accountNo", IFSC: "ifsc", PAN: "pan", Aadhaar: "aadhaar", UAN: "uan", PFNo: "pfNo", ESIIP: "esiIp",
  PFESICovered: "pfEsiCovered", PFApplicable: "pfApplicable", ESIApplicable: "esiApplicable", DeviceUserId: "deviceUserId",
};
const FLAGS: Col[] = ["PFESICovered", "PFApplicable", "ESIApplicable"];
const DATES: Col[] = ["DOB", "DOJ"];

function cellText(v: ExcelJS.CellValue): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("text" in v && v.text != null) return String(v.text);
    if ("result" in v && v.result != null) return String(v.result);
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
  }
  return String(v).trim();
}

export async function parseEmployeeWorkbook(buf: Buffer): Promise<{ rows: ImportRow[]; errors: { row: number; message: string }[] }> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    return { rows: [], errors: [{ row: 0, message: "This file is not a readable .xlsx workbook." }] };
  }
  const ws = wb.worksheets[0];
  const errors: { row: number; message: string }[] = [];
  const rows: ImportRow[] = [];
  if (!ws) return { rows, errors: [{ row: 0, message: "The workbook has no sheets." }] };
  const header = EMPLOYEE_COLUMNS.map((_, i) => cellText(ws.getRow(1).getCell(i + 1).value));
  const missing = EMPLOYEE_COLUMNS.filter((c, i) => header[i] !== c);
  if (missing.length) {
    return { rows, errors: [{ row: 1, message: `Header row doesn't match the template (first mismatch: ${missing[0]}). Download the template and paste your data into it.` }] };
  }
  const seen = new Map<string, number>();
  ws.eachRow((r, n) => {
    if (n === 1) return;
    const raw: Record<string, string> = {};
    EMPLOYEE_COLUMNS.forEach((c, i) => (raw[c] = cellText(r.getCell(i + 1).value)));
    if (Object.values(raw).every((v) => v === "")) return;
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
    rows.push({
      row: n,
      employee: parsed.data,
      salary: hasSalary ? { basic: num("Basic"), da: num("DA"), hra: num("HRA"), conveyance: num("Conveyance"), otherAllowance: num("OtherAllowance") } : null,
      shiftName: raw.Shift || null,
    });
  });
  return { rows, errors };
}

export async function buildEmployeeWorkbook(employees: ExportEmployee[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Employees");
  ws.addRow([...EMPLOYEE_COLUMNS]);
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1C2620" } };
  const yn = (v: unknown) => (v === false ? "N" : "Y");
  const d = (v: unknown) => (v ? new Date(v as string).toISOString().slice(0, 10) : "");
  for (const e of employees) {
    const rec: Record<string, unknown> = {};
    for (const c of EMPLOYEE_COLUMNS) {
      const f = FIELD[c];
      if (f) rec[c] = FLAGS.includes(c) ? yn(e[f]) : DATES.includes(c) ? d(e[f]) : (e[f] ?? "");
    }
    rec.Shift = e.shiftName ?? "";
    if (e.salary) {
      rec.Basic = e.salary.basic; rec.DA = e.salary.da; rec.HRA = e.salary.hra; rec.Conveyance = e.salary.conveyance; rec.OtherAllowance = e.salary.otherAllowance;
    }
    ws.addRow(EMPLOYEE_COLUMNS.map((c) => rec[c] ?? ""));
  }
  ws.columns.forEach((c) => (c.width = 16));
  // Text format keeps long numbers (UAN, Aadhaar, account) from turning into 1.00123E+11 in Excel.
  for (const c of ["AccountNo", "Aadhaar", "UAN", "ESIIP", "Mobile", "EmpCode"] as Col[]) ws.getColumn(EMPLOYEE_COLUMNS.indexOf(c) + 1).numFmt = "@";
  return Buffer.from(await wb.xlsx.writeBuffer());
}
