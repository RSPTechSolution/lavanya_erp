import ExcelJS from "exceljs";
import { t, monthIn, type MsgKey } from "@/i18n";
import type { Lang } from "@/i18n/langs";

export type RegisterRow = {
  empCode: string; name: string;
  /** One day code per date: P, A, HD, WO, H, MP, a leave type's code, or L for leave without a type. They stay English in every language. */
  cells: string[];
  present: number; halfDays: number; paidLeave: number; absent: number; missedPunch: number; otHours: number;
  /** Leave days by code (L = without a type). Without it, one Leave column shows paidLeave. */
  leaveByCode?: Record<string, number>;
};

const CODES = ["P", "HD", "L", "A", "MP", "WO", "H"] as const;

/** The monthly attendance register, with headings in `lang` and a legend of the day codes below the table. */
export async function buildAttendanceRegister(data: { company: string; year: number; month: number; dates: string[]; rows: RegisterRow[]; leaveTypes?: { code: string; name: string }[] }, lang: Lang): Promise<Buffer> {
  // A column for each leave type someone took this month (in the settings' order), then L for leave without a type.
  const taken = (c: string) => data.rows.some((r) => (r.leaveByCode?.[c] ?? 0) > 0);
  const leaveCols = [...(data.leaveTypes ?? []).map((x) => x.code), "L"].filter(taken);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(t(lang, "reports.register"));
  ws.addRow([t(lang, "reports.registerTitle", { company: data.company, month: monthIn(lang, data.year, data.month) })]).font = { bold: true, size: 13 };
  const h = ws.addRow([
    t(lang, "reports.code"), t(lang, "reports.name"), ...data.dates.map((d) => Number(d.slice(8))),
    t(lang, "reports.present"), t(lang, "reports.half"), ...(leaveCols.length ? leaveCols : [t(lang, "reports.leave")]), t(lang, "reports.absent"), t(lang, "reports.missed"), t(lang, "reports.otHours"),
  ]);
  h.font = { bold: true, color: { argb: "FFFFFFFF" } };
  h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1C2620" } };
  for (const r of data.rows) ws.addRow([r.empCode, r.name, ...r.cells, r.present, r.halfDays, ...(leaveCols.length ? leaveCols.map((c) => r.leaveByCode?.[c] ?? 0) : [r.paidLeave]), r.absent, r.missedPunch, r.otHours]);
  ws.addRow([]);
  ws.addRow([t(lang, "reports.legend")]).font = { bold: true };
  for (const c of CODES) ws.addRow([c, t(lang, `common.status.${c}` as MsgKey)]);
  for (const x of data.leaveTypes ?? []) ws.addRow([x.code, x.name]);
  ws.getColumn(2).width = 24;
  for (let i = 3; i < 3 + data.dates.length; i++) ws.getColumn(i).width = 4;
  return Buffer.from(await wb.xlsx.writeBuffer());
}
