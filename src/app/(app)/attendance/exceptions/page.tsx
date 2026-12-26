import Link from "@/components/Link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { getHrLateArrivals, getHrMissedPunches } from "@/lib/hr/attendance";
import { fmtTime } from "@/lib/format";
import { getT } from "@/i18n/server";
import { dateIn } from "@/i18n";
import { loadTermsFor, personIn } from "@/lib/names/display";

export default async function ExceptionsPage() {
  const user = await requireUser();
  const { lang, t } = await getT();
  const fmtDate = (d: string) => dateIn(lang, d);
  const [missedRaw, lateRaw] = await (async () => {
    if (user.role === "HR") {
      const hrEmps = await prisma.hrEmployee.findMany({ select: { id: true, sourceEmployeeId: true, empCode: true, name: true, department: true, nameHi: true, namePa: true } });
      const byId = new Map(hrEmps.map((e) => [e.id, e]));
      const [mp, lt] = await Promise.all([getHrMissedPunches(hrEmps), getHrLateArrivals(hrEmps, 50)]);
      return [
        mp.map((d) => ({ id: `${d.hrEmployeeId}-${d.date}`, date: d.date, inTime: d.inTime, employee: byId.get(d.hrEmployeeId)! })),
        lt.map((d) => ({ id: `${d.hrEmployeeId}-${d.date}`, date: d.date, inTime: d.inTime, lateMinutes: d.lateMinutes, employee: byId.get(d.hrEmployeeId)! })),
      ] as const;
    }
    return Promise.all([
      prisma.attendanceDay.findMany({ where: { status: "MP", employee: employeeScope(user) }, include: { employee: true }, orderBy: { date: "desc" } }),
      prisma.attendanceDay.findMany({ where: { lateMinutes: { gt: 0 }, employee: employeeScope(user) }, include: { employee: true }, orderBy: { date: "desc" }, take: 50 }),
    ]);
  })();
  const terms = await loadTermsFor(lang);
  const missed = missedRaw.map((d) => ({ ...d, employee: personIn(lang, d.employee, terms) }));
  const late = lateRaw.map((d) => ({ ...d, employee: personIn(lang, d.employee, terms) }));
  return (
    <>
      <div className="ph-head"><div><h1>{t("att.exceptions")}</h1><div className="sub"><Link href="/attendance">{t("nav.attendance")}</Link> · {t("att.exceptionsSub")}</div></div></div>
      <section className="panel">
        <div className="panel-h"><h2>{t("att.missedPunches")}</h2><span className="m">{t("att.missedOpen", { n: missed.length })}</span></div>
        {missed.length === 0 ? <div className="empty"><b>{t("att.noMissed")}</b>{t("att.noMissedNote")}</div> : (
          <div className="tbl-wrap"><table className="tbl"><thead><tr><th>{t("common.date")}</th><th>{t("emps.code")}</th><th>{t("att.employee")}</th><th>{t("emp.department")}</th><th>{t("att.punch")}</th><th></th></tr></thead><tbody>
            {missed.map((d) => (
              <tr key={d.id}><td>{fmtDate(d.date)}</td><td><span className="code">{d.employee.empCode}</span></td><td>{d.employee.name}</td><td>{d.employee.department ?? "—"}</td><td className="t">{t("att.inOutMissing", { time: fmtTime(d.inTime) })}</td>
                <td className="r"><Link className="btn sm" href={`/attendance?date=${d.date}&show=mp`}>{t("att.fixThatDay")}</Link></td></tr>
            ))}
          </tbody></table></div>
        )}
      </section>
      <section className="panel">
        <div className="panel-h"><h2>{t("att.lateArrivals")}</h2><span className="m">{t("att.recent50")}</span></div>
        {late.length === 0 ? <div className="empty"><b>{t("att.noLate")}</b></div> : (
          <div className="tbl-wrap"><table className="tbl"><thead><tr><th>{t("common.date")}</th><th>{t("att.employee")}</th><th>{t("emp.in")}</th><th className="r">{t("att.lateBy")}</th></tr></thead><tbody>
            {late.map((d) => <tr key={d.id}><td>{fmtDate(d.date)}</td><td>{d.employee.name}</td><td className="t">{fmtTime(d.inTime)}</td><td className="t r">{t("att.min", { n: d.lateMinutes })}</td></tr>)}
          </tbody></table></div>
        )}
      </section>
    </>
  );
}
