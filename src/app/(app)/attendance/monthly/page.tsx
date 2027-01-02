import Link from "@/components/Link";
import { SoftLinks } from "@/components/SoftLinks";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { getHrAttendanceDays } from "@/lib/hr/attendance";
import { getSettingsMap } from "@/lib/settings";
import { monthDates, summarizeMonth, dayStatus } from "@/lib/attendance/summary";
import { fmtMinutes, ymd } from "@/lib/format";
import { getT } from "@/i18n/server";
import { monthIn, type MsgKey } from "@/i18n";
import { loadTermsFor, personIn } from "@/lib/names/display";
import { cellTimes } from "@/lib/attendance/cellTimes";
import { listLeaveTypes } from "@/lib/leave/types";
import { sortByCode } from "@/lib/empCode";

const CELL: Record<string, { t: string; bg: string; c: string }> = {
  P: { t: "P", bg: "var(--sage-l)", c: "var(--sage-d)" },
  HD: { t: "½", bg: "var(--amber-l)", c: "var(--amber-d)" },
  L: { t: "L", bg: "#6f9ad024", c: "#a9c6f0" },
  A: { t: "A", bg: "transparent", c: "var(--s4)" },
  WO: { t: "–", bg: "var(--s1)", c: "var(--s4)" },
  H: { t: "H", bg: "var(--s1)", c: "var(--s5)" },
  MP: { t: "!", bg: "var(--orange-l)", c: "var(--orange2)" },
};

export default async function MonthlyPage({ searchParams }: { searchParams: Promise<{ month?: string; view?: string }> }) {
  const user = await requireUser();
  const { lang, t } = await getT();
  const monthName = (y: number, mo: number) => monthIn(lang, y, mo);
  const { month: m, view } = await searchParams;
  const timeView = view === "time";
  const v = timeView ? "&view=time" : "";
  const ym = m && /^\d{4}-\d{2}$/.test(m) ? m : ymd(new Date()).slice(0, 7);
  const year = Number(ym.slice(0, 4));
  const month = Number(ym.slice(5, 7));
  const dates = monthDates(year, month);
  const today = ymd(new Date());
  const isHr = user.role === "HR";
  const [employees, days, hol, settings] = await (async () => {
    if (isHr) {
      const [emps, h, s] = await Promise.all([
        prisma.hrEmployee.findMany({ where: { active: true }, orderBy: { empCode: "asc" } }).then((r) => sortByCode(r)),
        prisma.holiday.findMany({ where: { date: { gte: dates[0], lte: dates[dates.length - 1] } } }),
        getSettingsMap(),
      ]);
      const d = await getHrAttendanceDays(emps, { from: dates[0], to: dates[dates.length - 1] });
      return [emps, d.map((x) => ({ ...x, employeeId: x.hrEmployeeId })), h, s] as const;
    }
    return Promise.all([
      prisma.employee.findMany({ where: { ...employeeScope(user), active: true }, orderBy: { empCode: "asc" } }).then((r) => sortByCode(r)),
      prisma.attendanceDay.findMany({ where: { date: { gte: dates[0], lte: dates[dates.length - 1] }, employee: employeeScope(user) } }),
      prisma.holiday.findMany({ where: { date: { gte: dates[0], lte: dates[dates.length - 1] } } }),
      getSettingsMap(),
    ]);
  })();
  const holidays = new Set(hol.map((h) => h.date));
  const leaveCode = new Map((await listLeaveTypes()).map((x) => [x.id, x.code]));
  const terms = await loadTermsFor(lang);
  const weeklyOff = Number(settings["attendance.weeklyOff"]);
  const byPerson = new Map<number, (typeof days)[number][]>();
  for (const d of days) byPerson.set(d.employeeId, [...(byPerson.get(d.employeeId) ?? []), d]);
  const prev = new Date(year, month - 2, 1);
  const next = new Date(year, month, 1);
  const k = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  return (
    <>
      <div className="ph-head">
        <div><h1>{monthName(year, month)}</h1><div className="sub"><Link href="/attendance">{t("nav.attendance")}</Link> · {t("att.monthlySub")}</div></div>
        <span className="sp" />
        <Link className="btn" href={`?month=${k(prev)}${v}`}>← {monthName(prev.getFullYear(), prev.getMonth() + 1)}</Link>
        <Link className="btn" href={`?month=${k(next)}${v}`}>{monthName(next.getFullYear(), next.getMonth() + 1)} →</Link>
        {!isHr && <Link className="btn p" href={`/attendance/import?month=${ym}`}>{t("att.import")}</Link>}
      </div>
      <section className="panel"><div className="panel-h"><h2>{t("att.companySheets")}</h2>
        <div className="r">
          <a className="btn sm" href={`/api/reports/company/performance.xlsx?month=${ym}`}>{t("att.performance")} · Excel</a>
          <a className="btn sm" href={`/api/reports/company/performance.pdf?month=${ym}`}>{t("att.performance")} · PDF</a>
          <a className="btn sm" href={`/api/reports/company/muster.xlsx?month=${ym}`}>{t("att.muster")} · Excel</a>
          <a className="btn sm" href={`/api/reports/company/muster.pdf?month=${ym}`}>{t("att.muster")} · PDF</a>
        </div></div></section>
      <section className="panel">
        <div className="panel-h"><h2>{t("att.register")}</h2><span className="m">{t("att.clickDay")}</span>
          <div className="r"><div className="seg" role="group" aria-label={t("att.view")}>
            <Link href={`?month=${ym}`} className={timeView ? undefined : "on"} aria-current={timeView ? undefined : "true"}>{t("att.viewStatus")}</Link>
            <Link href={`?month=${ym}&view=time`} className={timeView ? "on" : undefined} aria-current={timeView ? "true" : undefined}>{t("att.viewTime")}</Link>
          </div></div></div>
        <div className="day-legend" aria-label={t("att.legend")}>{Object.entries(CELL).map(([code, c]) => <span key={code}><b style={{ background: c.bg, color: c.c }}>{c.t}</b> = {t(`common.status.${code}` as MsgKey)}</span>)}
          {timeView && <span className="time-key"><b className="tk"><i>09:00</i><i className="o">17:00</i></b> {t("att.timeKeyInOut")} · <i className="late">09:25</i> {t("att.timeKeyLate")} · <i className="miss">!</i> {t("att.timeKeyMissing")}</span>}</div>
        <div className="tbl-wrap"><table className={`tbl reg${timeView ? " reg-time" : ""}`} style={{ fontSize: 12 }}>
          <thead><tr><th className="stick">{t("att.employee")}</th>{dates.map((d) => <th key={d} className="dc-h" style={{ padding: "8px 0", textAlign: "center", width: timeView ? 48 : 26 }}>{Number(d.slice(8))}</th>)}<th className="r">P</th><th className="r">½</th><th className="r">L</th><th className="r">A</th><th className="r">!</th><th className="r">OT</th></tr></thead>
          <SoftLinks>
            {employees.map((e) => {
              const mine = byPerson.get(e.id) ?? [];
              const rec = new Map(mine.map((d) => [d.date, d.status]));
              const byDate = new Map(mine.map((d) => [d.date, d]));
              const s = summarizeMonth({ year, month, days: mine, holidays, weeklyOff, doj: e.doj, dol: e.dol });
              const name = personIn(lang, e, terms).name;
              return (
                <tr key={e.id} title={name}>
                  <td className="stick"><span className="code">{e.empCode}</span> {name}</td>
                  {dates.map((d) => {
                    const future = d > today;
                    const st = future && !rec.get(d) ? null : dayStatus(d, rec.get(d), holidays, weeklyOff);
                    const c = st ? CELL[st] : null;
                    // Leave shows its type's code (CL, SL …); leave without a type keeps L.
                    const typeId = st === "L" ? byDate.get(d)?.leaveTypeId : null;
                    const label = (typeId != null ? leaveCode.get(typeId) : undefined) ?? c?.t;
                    const tm = cellTimes(byDate.get(d));
                    const cls = [st ? `d-${st}` : "", timeView && tm ? "tm" : ""].filter(Boolean).join(" ") || undefined;
                    return (
                      <td key={d} className="dc">
                        <a href={`/attendance?date=${d}`} className={cls} title={tm ? `${d.slice(8)} · ${tm.title}` : undefined}>
                          {timeView && tm
                            ? <><i className={tm.late ? "late" : undefined}>{tm.inT || "—"}</i><i className={tm.missing ? "o miss" : "o"}>{tm.outT || "\u00a0"}</i></>
                            : label ?? "·"}
                        </a>
                      </td>
                    );
                  })}
                  <td className="t r">{s.present}</td><td className="t r">{s.halfDays}</td><td className="t r">{s.paidLeave}</td><td className="t r">{s.absent}</td>
                  <td className="t r">{s.missedPunch ? <span className="chip o">{s.missedPunch}</span> : 0}</td><td className="t r">{fmtMinutes(s.otMinutes)}</td>
                </tr>
              );
            })}
          </SoftLinks>
        </table></div>
        {employees.length === 0 && <div className="empty"><b>{t("att.noActive")}</b></div>}
      </section>
    </>
  );
}
