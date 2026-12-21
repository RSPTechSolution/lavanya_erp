import ExcelJS from "exceljs";
import { t, monthIn, type MsgKey } from "@/i18n";
import type { Lang } from "@/i18n/langs";

export type SheetRow = {
  empCode: string; name: string; department?: string | null; designation?: string | null;
  uan?: string | null; esiIp?: string | null; bankName?: string | null; accountNo?: string | null; ifsc?: string | null;
  daysInMonth: number; paidDays: number;
  basic: number; da: number; hra: number; conveyance: number; otherAllowance: number; otPay: number; gross: number;
  pfEmployee: number; esiEmployee: number; lwfEmployee: number; loanDeduction: number; advanceDeduction: number; otherDeduction: number;
  totalDeductions: number; netPay: number;
};

const COLS: [keyof SheetRow, MsgKey][] = [
  ["empCode", "reports.code"], ["name", "reports.name"], ["department", "reports.department"], ["uan", "reports.uan"], ["esiIp", "reports.esiIp"],
  ["paidDays", "reports.paidDays"], ["basic", "reports.basic"], ["da", "reports.da"], ["hra", "reports.hra"], ["conveyance", "reports.conveyance"], ["otherAllowance", "reports.other"], ["otPay", "reports.overtime"], ["gross", "reports.gross"],
  ["pfEmployee", "reports.pf"], ["esiEmployee", "reports.esi"], ["lwfEmployee", "reports.lwf"], ["loanDeduction", "reports.loan"], ["advanceDeduction", "reports.advance"], ["otherDeduction", "reports.otherDed"], ["totalDeductions", "reports.totalDed"], ["netPay", "reports.netPay"],
  ["bankName", "reports.bank"], ["accountNo", "reports.account"], ["ifsc", "reports.ifsc"],
];
const MONEY = new Set<keyof SheetRow>(["basic", "da", "hra", "conveyance", "otherAllowance", "otPay", "gross", "pfEmployee", "esiEmployee", "lwfEmployee", "loanDeduction", "advanceDeduction", "otherDeduction", "totalDeductions", "netPay"]);

export async function buildSalarySheet(meta: { company: string; year: number; month: number; lang: Lang }, rows: SheetRow[]): Promise<Buffer> {
  const { lang } = meta;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(t(lang, "reports.salarySheet"), { views: [{ state: "frozen", ySplit: 3, xSplit: 2 }] });
  ws.addRow([t(lang, "reports.salaryTitle", { company: meta.company, month: monthIn(lang, meta.year, meta.month) })]).font = { bold: true, size: 14 };
  ws.addRow([]);
  const h = ws.addRow(COLS.map(([, l]) => t(lang, l)));
  h.font = { bold: true, color: { argb: "FFFFFFFF" } };
  h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1C2620" } };
  for (const r of rows) ws.addRow(COLS.map(([k]) => r[k] ?? ""));
  const total = ws.addRow(COLS.map(([k], i) => (i === 1 ? t(lang, "reports.total") : MONEY.has(k) ? rows.reduce((sum, r) => sum + (r[k] as number), 0) : "")));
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
