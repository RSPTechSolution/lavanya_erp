import ExcelJS from "exceljs";

export type SheetRow = {
  empCode: string; name: string; department?: string | null; designation?: string | null;
  uan?: string | null; esiIp?: string | null; bankName?: string | null; accountNo?: string | null; ifsc?: string | null;
  daysInMonth: number; paidDays: number;
  basic: number; da: number; hra: number; conveyance: number; otherAllowance: number; otPay: number; gross: number;
  pfEmployee: number; esiEmployee: number; lwfEmployee: number; loanDeduction: number; advanceDeduction: number; otherDeduction: number;
  totalDeductions: number; netPay: number;
};

const COLS: [keyof SheetRow, string][] = [
  ["empCode", "Code"], ["name", "Name"], ["department", "Department"], ["uan", "UAN"], ["esiIp", "ESI IP"],
  ["paidDays", "Paid days"], ["basic", "Basic"], ["da", "DA"], ["hra", "HRA"], ["conveyance", "Conveyance"], ["otherAllowance", "Other"], ["otPay", "Overtime"], ["gross", "Gross"],
  ["pfEmployee", "PF"], ["esiEmployee", "ESI"], ["lwfEmployee", "LWF"], ["loanDeduction", "Loan"], ["advanceDeduction", "Advance"], ["otherDeduction", "Other ded."], ["totalDeductions", "Total ded."], ["netPay", "Net pay"],
  ["bankName", "Bank"], ["accountNo", "Account"], ["ifsc", "IFSC"],
];
const MONEY = new Set<keyof SheetRow>(["basic", "da", "hra", "conveyance", "otherAllowance", "otPay", "gross", "pfEmployee", "esiEmployee", "lwfEmployee", "loanDeduction", "advanceDeduction", "otherDeduction", "totalDeductions", "netPay"]);

export async function buildSalarySheet(meta: { company: string; month: string }, rows: SheetRow[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Salary sheet", { views: [{ state: "frozen", ySplit: 3, xSplit: 2 }] });
  ws.addRow([`${meta.company} — Salary sheet — ${meta.month}`]).font = { bold: true, size: 14 };
  ws.addRow([]);
  const h = ws.addRow(COLS.map(([, l]) => l));
  h.font = { bold: true, color: { argb: "FFFFFFFF" } };
  h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1C2620" } };
  for (const r of rows) ws.addRow(COLS.map(([k]) => r[k] ?? ""));
  const total = ws.addRow(COLS.map(([k], i) => (i === 1 ? "TOTAL" : MONEY.has(k) ? rows.reduce((t, r) => t + (r[k] as number), 0) : "")));
  total.font = { bold: true };
  total.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEF0EE" } };
  COLS.forEach(([k], i) => {
    const c = ws.getColumn(i + 1);
    c.width = k === "name" ? 24 : 12;
    if (MONEY.has(k)) c.numFmt = "#,##,##0";
    if (k === "uan" || k === "accountNo" || k === "esiIp") c.numFmt = "@";
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
