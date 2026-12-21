import ExcelJS from "exceljs";
import { t, monthIn, type MsgKey } from "@/i18n";
import type { Lang } from "@/i18n/langs";

export type RegisterRow = {
  empCode: string; name: string;
  /** One day code per date: P, A, HD, L, WO, H or MP. They stay English in every language. */
  cells: string[];
  present: number; halfDays: number; paidLeave: number; absent: number; missedPunch: number; otHours: number;
};

const CODES = ["P", "HD", "L", "A", "MP", "WO", "H"] as const;

/** The monthly attendance register, with headings in `lang` and a legend of the day codes below the table. */
export async function buildAttendanceRegister(data: { company: string; year: number; month: number; dates: string[]; rows: RegisterRow[] }, lang: Lang): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(t(lang, "reports.register"));
  ws.addRow([t(lang, "reports.registerTitle", { company: data.company, month: monthIn(lang, data.year, data.month) })]).font = { bold: true, size: 13 };
  const h = ws.addRow([
    t(lang, "reports.code"), t(lang, "reports.name"), ...data.dates.map((d) => Number(d.slice(8))),
    t(lang, "reports.present"), t(lang, "reports.half"), t(lang, "reports.leave"), t(lang, "reports.absent"), t(lang, "reports.missed"), t(lang, "reports.otHours"),
  ]);
  h.font = { bold: true, color: { argb: "FFFFFFFF" } };
  h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1C2620" } };
  for (const r of data.rows) ws.addRow([r.empCode, r.name, ...r.cells, r.present, r.halfDays, r.paidLeave, r.absent, r.missedPunch, r.otHours]);
  ws.addRow([]);
  ws.addRow([t(lang, "reports.legend")]).font = { bold: true };
  for (const c of CODES) ws.addRow([c, t(lang, `common.status.${c}` as MsgKey)]);
  ws.getColumn(2).width = 24;
  for (let i = 3; i < 3 + data.dates.length; i++) ws.getColumn(i).width = 4;
  return Buffer.from(await wb.xlsx.writeBuffer());
}
