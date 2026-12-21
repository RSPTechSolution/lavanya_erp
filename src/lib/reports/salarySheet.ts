import { t, monthIn, type MsgKey } from "@/i18n";
import type { Lang } from "@/i18n/langs";
import { gridToXlsx, type Cell, type Grid, type Row } from "./grid";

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

/** Width of each column against a money column. */
const WIDE: Partial<Record<keyof SheetRow, number>> = { empCode: 1.1, name: 3.4, department: 1.8, uan: 2, esiIp: 1.8, paidDays: 1.2, bankName: 3, accountNo: 2.6, ifsc: 2 };

type Meta = { company: string; year: number; month: number; lang: Lang };
export const buildSalarySheet = (meta: Meta, rows: SheetRow[]): Promise<Buffer> => gridToXlsx(salaryGrid(meta, rows));

/** One boxed line per worker, in the look of Monthly Performance. A column nobody has a figure in is left out. */
export function salaryGrid(meta: Meta, rows: SheetRow[]): Grid {
  const { lang } = meta;
  const keep = new Set<keyof SheetRow>(["empCode", "name", "paidDays", "gross", "totalDeductions", "netPay"]);
  const shown = COLS.filter(([k]) => keep.has(k) || rows.some((r) => r[k]));
  const width = shown.map(([k]) => WIDE[k] ?? 1.35);
  const unit = 812 / width.reduce((a, b) => a + b, 0);
  const line = (cell: (k: keyof SheetRow, label: MsgKey) => string | number): Row => ({
    box: true,
    cells: shown.map(([k, label], col): Cell => {
      const text = cell(k, label);
      return { col, text, bold: true, align: MONEY.has(k) || k === "paidDays" ? "right" : "left", decimals: k === "paidDays" ? 1 : 0 };
    }),
  });
  return {
    name: t(lang, "reports.salarySheet"), landscape: true, cols: width.map((w) => w * unit), rowHeight: 10.4, fontSize: 6.93, font: "Calibri", scale: 0.63, margin: { top: 16, bottom: 14 },
    header: [
      { box: true, cells: [{ col: 0, span: shown.length, text: t(lang, "reports.salaryTitle", { company: meta.company.toUpperCase(), month: monthIn(lang, meta.year, meta.month) }), bold: true, align: "center" }] },
      { box: true, cells: [] },
      line((_, label) => t(lang, label)),
    ],
    blocks: [
      ...rows.map((r) => [line((k) => { const v = r[k]; return k === "name" ? r.name.toUpperCase() : v === 0 && !keep.has(k) ? "" : v ?? ""; })]),
      [line((k) => (k === "name" ? t(lang, "reports.total") : MONEY.has(k) ? rows.reduce((sum, r) => sum + (r[k] as number), 0) : ""))],
    ],
  };
}
