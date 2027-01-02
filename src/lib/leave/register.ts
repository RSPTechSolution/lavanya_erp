import { prisma } from "@/lib/db";
import { employeeScope } from "@/lib/access";
import type { SessionUser } from "@/lib/session";
import { getSettingsMap } from "@/lib/settings";
import { t, monthIn, monthNames } from "@/i18n";
import type { Lang } from "@/i18n/langs";
import { loadTerms, personIn } from "@/lib/names/display";
import type { Grid, Row, Cell } from "@/lib/reports/grid";
import { listLeaveTypes, type LeaveTypeRow } from "./types";
import { loadBalances, loadLeaveDays, leaveDayValue, type BalanceRow } from "./balance";
import { sortByCode } from "@/lib/empCode";

export type RegisterPerson = { empCode: string; name: string; rows: Map<number, BalanceRow>; dates: string };
const FIGURES = ["leave.col.carried", "leave.col.quota", "leave.col.adj", "leave.col.taken", "leave.col.left"] as const;

const pad = (n: number) => String(n).padStart(2, "0");
const dayLabel = (lang: Lang, date: string) => `${Number(date.slice(8))} ${monthNames(lang)[Number(date.slice(5, 7)) - 1].slice(0, lang === "en" ? 3 : undefined)}`;

/**
 * Every employee's leave for a year, or a month of it, on the user's side.
 * Per type: carried in, the year's quota, adjustments, days taken in the period, and the balance at the period's end.
 */
export async function loadLeaveRegister(user: Pick<SessionUser, "role">, year: number, month: number | null, lang: Lang): Promise<{ company: string; types: LeaveTypeRow[]; people: RegisterPerson[] }> {
  const hr = user.role === "HR";
  const from = month ? `${year}-${pad(month)}-01` : `${year}-01-01`;
  const to = month ? `${year}-${pad(month)}-${pad(new Date(year, month, 0).getDate())}` : `${year}-12-31`;
  const start = new Date(`${from}T00:00:00`);
  const who = { OR: [{ active: true }, { dol: { gte: start } }] };
  const [settings, types, people] = await Promise.all([
    getSettingsMap(),
    listLeaveTypes(),
    hr
      ? prisma.hrEmployee.findMany({ where: who, orderBy: { empCode: "asc" } }).then((r) => sortByCode(r))
      : prisma.employee.findMany({ where: { AND: [who, employeeScope(user)] }, orderBy: { empCode: "asc" } }).then((r) => sortByCode(r)),
  ]);
  const ids = people.map((p) => p.id);
  const [balances, days, terms] = await Promise.all([
    loadBalances(hr ? "HR" : "ADMIN", ids, year),
    loadLeaveDays(hr ? "HR" : "ADMIN", ids, `${year}-01-01`, to),
    lang === "en" ? Promise.resolve(new Map()) : loadTerms(),
  ]);
  const code = new Map(types.map((x) => [x.id, x.code]));
  return {
    company: settings["company.name"], types,
    people: people.map((p) => {
      const mine = days.filter((d) => d.personId === p.id);
      const rows = new Map<number, BalanceRow>();
      for (const x of types) {
        const b = balances.get(p.id)?.get(x.id) ?? { opening: 0, quota: 0, adjusted: 0, taken: 0, balance: 0 };
        const used = (inPeriod: boolean) => mine.filter((d) => d.leaveTypeId === x.id && (!inPeriod || d.date >= from)).reduce((s, d) => s + leaveDayValue(d.status, d.leaveTypeId), 0);
        rows.set(x.id, { ...b, taken: used(true), balance: b.opening + b.quota + b.adjusted - used(false) });
      }
      // The dates in the period, grouped by type: "CL 3 Jan, 4 Jan · EL ½ 9 Feb". L is leave without a type.
      const inPeriod = mine.filter((d) => d.date >= from && (d.status === "L" || d.leaveTypeId != null));
      const groups = [...types.map((x) => x.id as number | null), null]
        .map((id) => ({ c: id == null ? "L" : code.get(id)!, days: inPeriod.filter((d) => d.leaveTypeId === id) }))
        .filter((g) => g.days.length)
        .map((g) => `${g.c} ${g.days.map((d) => (d.status === "HD" ? "½ " : "") + dayLabel(lang, d.date)).join(", ")}`);
      return { empCode: p.empCode, name: personIn(lang, p, terms).name, rows, dates: groups.join(" · ") };
    }),
  };
}

/** The Leave Register as a printed grid: landscape, a group of five figures per leave type, then the dates. */
export function leaveRegisterGrid(o: { company: string; lang: Lang; year: number; month: number | null; types: LeaveTypeRow[]; people: RegisterPerson[] }): Grid {
  const L = o.lang;
  // The page is 806pt wide inside its margins: the figures shrink so the dates keep at least 100pt.
  const fixed = [24, 44, 120];
  const base = fixed.reduce((a, b) => a + b, 0);
  const fig = Math.min(27, Math.floor((806 - base - 100) / (5 * Math.max(1, o.types.length))));
  const used = base + o.types.length * 5 * fig;
  const cols = [...fixed, ...o.types.flatMap(() => Array(5).fill(fig)), 806 - used];
  const last = cols.length - 1;
  const period = o.month ? monthIn(L, o.year, o.month) : String(o.year);
  const head = (col: number, text: string | number, x: Partial<Cell> = {}): Cell => ({ col, text, bold: true, align: "center", ...x });
  const title: Row = { cells: [{ col: 0, span: cols.length, text: t(L, "leave.registerTitle", { company: o.company, period }), bold: true, size: 11, align: "left" }], h: 20 };
  const groupRow: Row = { box: true, cells: [
    head(0, t(L, "leave.col.sr")), head(1, t(L, "reports.code")), head(2, t(L, "reports.name"), { align: "left" }),
    ...o.types.map((x, i) => head(3 + i * 5, x.code, { span: 5 })),
    head(last, t(L, "leave.col.dates"), { align: "left" }),
  ] };
  const subRow: Row = { box: true, cells: [head(0, ""), head(1, ""), head(2, ""), ...o.types.flatMap((_, i) => FIGURES.map((f, j) => head(3 + i * 5 + j, t(L, f), { size: 6.5 }))), head(last, "")] };
  const n = (col: number, v: number, bold = false): Cell => ({ col, text: v, align: "right", decimals: Number.isInteger(v) ? 0 : 1, bold });
  return {
    name: t(L, "leave.register"), landscape: true, cols, rowHeight: 14, fontSize: 8, font: "Calibri", scale: 1, margin: { top: 24, bottom: 24 },
    header: [title, groupRow, subRow],
    blocks: o.people.map((p, i) => [{ box: true, cells: [
      n(0, i + 1), { col: 1, text: p.empCode, align: "center" }, { col: 2, text: p.name, clip: true },
      ...o.types.flatMap((x, k) => {
        const b = p.rows.get(x.id) ?? { opening: 0, quota: 0, adjusted: 0, taken: 0, balance: 0 };
        return [n(3 + k * 5, b.opening), n(4 + k * 5, b.quota), n(5 + k * 5, b.adjusted), n(6 + k * 5, b.taken), n(7 + k * 5, b.balance, true)];
      }),
      { col: last, text: p.dates, clip: true, size: 7 },
    ] }]),
  };
}
