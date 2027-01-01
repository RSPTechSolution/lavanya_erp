import Link from "@/components/Link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getEmployeeForUser, getHrEmployeeForUser } from "@/lib/access";
import { getHrAttendanceDays } from "@/lib/hr/attendance";
import { inr, fmtTime, fmtMinutes } from "@/lib/format";
import { EmployeeForm } from "../EmployeeForm";
import { SalaryForm } from "../SalaryForm";
import { DeleteSalary } from "../DeleteSalary";
import { DeleteEmployee } from "../DeleteEmployee";
import { getT } from "@/i18n/server";
import { dateIn, type MsgKey } from "@/i18n";
import { newestSalaryFirst } from "@/lib/payroll/salary";
import { loadTermsFor, personIn } from "@/lib/names/display";
import { LeaveTab } from "./LeaveTab";

const TABS = [
  ["personal", "emp.tabPersonal"],
  ["statutory", null],
  ["bank", "emp.tabBank"],
  ["salary", "emp.tabSalary"],
  ["loans", "emp.tabLoans"],
  ["leave", "emp.tabLeave"],
  ["attendance", "nav.attendance"],
] as const satisfies readonly (readonly [string, MsgKey | null])[];

export default async function EmployeePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; year?: string }> }) {
  const user = await requireUser();
  const { lang, t } = await getT();
  const fmtDate = (d: Date | string | null | undefined) => dateIn(lang, d);
  const { id } = await params;
  const { tab = "personal", year: yearParam } = await searchParams;
  const year = /^\d{4}$/.test(yearParam ?? "") ? Number(yearParam) : new Date().getFullYear();
  const isHr = user.role === "HR";

  const [e, shifts, salaries, loans, days] = await (async () => {
    if (isHr) {
      const hrEmp = await getHrEmployeeForUser(user, Number(id));
      const [sh, sal, ln, d] = await Promise.all([
        prisma.shift.findMany({ select: { id: true, name: true } }),
        prisma.hrSalaryStructure.findMany({ where: { hrEmployeeId: hrEmp.id }, orderBy: newestSalaryFirst }),
        prisma.hrLoan.findMany({ where: { hrEmployeeId: hrEmp.id }, orderBy: { createdAt: "desc" } }),
        getHrAttendanceDays([hrEmp]).then((all) => all.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 31)),
      ]);
      return [hrEmp, sh, sal, ln, d] as const;
    }
    const emp = await getEmployeeForUser(user, Number(id));
    const [sh, sal, ln, d] = await Promise.all([
      prisma.shift.findMany({ select: { id: true, name: true } }),
      prisma.salaryStructure.findMany({ where: { employeeId: emp.id }, orderBy: newestSalaryFirst }),
      prisma.loan.findMany({ where: { employeeId: emp.id }, orderBy: { createdAt: "desc" } }),
      prisma.attendanceDay.findMany({ where: { employeeId: emp.id }, orderBy: { date: "desc" }, take: 31 }),
    ]);
    return [emp, sh, sal, ln, d] as const;
  })();
  const cur = salaries[0];
  const formTab = tab === "personal" || tab === "statutory" || tab === "bank";
  // The heading in the screen's language; the form below keeps every stored value as it is.
  const head = personIn(lang, e, await loadTermsFor(lang));
  return (
    <>
      <div className="ph-head">
        <div>
          <h1>{head.name}</h1>
          <div className="sub"><Link href="/employees">{t("nav.employees")}</Link> · <span className="code">{e.empCode}</span> · {head.department ?? t("emp.noDepartment")} {e.active ? "" : `· ${t("emps.left")}`}</div>
        </div>
        <span className="sp" />
        {e.pfEsiCovered ? <span className="chip">{t("emp.pfEsiCovered")}</span> : <span className="chip g">{t("emps.notCovered")}</span>}
        {cur && <span className="chip dk">{t("emp.grossN", { amount: inr(cur.basic + cur.da + cur.hra + cur.conveyance + cur.otherAllowance) })}</span>}
        <DeleteEmployee employeeId={e.id} name={head.name} code={e.empCode} hr={isHr} />
      </div>
      <section className="panel">
        <nav className="tabs">{TABS.map(([k, l]) => <Link key={k} href={`?tab=${k}`} className={tab === k ? "on" : ""}>{l ? t(l) : "PF / ESI"}</Link>)}</nav>
        {formTab && <EmployeeForm employee={e as unknown as Record<string, unknown> & { id: number }} shifts={shifts} role={user.role} section={tab as "personal"} />}
        {tab === "salary" && (
          <>
            <SalaryForm employeeId={e.id} current={cur ? { basic: cur.basic, da: cur.da, hra: cur.hra, conveyance: cur.conveyance, otherAllowance: cur.otherAllowance, otRatePerHour: cur.otRatePerHour } : undefined} />
            <div className="panel-h"><h3>{t("emp.salaryHistory")}</h3><span className="m">{t("emp.salaryHistoryNote")}</span></div>
            {salaries.length === 0 ? <div className="empty"><b>{t("emp.noSalarySet")}</b>{t("emp.noSalaryNote")}</div> : (
              <div className="tbl-wrap"><table className="tbl"><thead><tr><th>{t("emp.from")}</th><th className="r">{t("slip.basic")}</th><th className="r">DA</th><th className="r">HRA</th><th className="r">{t("slip.conveyance")}</th><th className="r">{t("slip.other")}</th><th className="r">{t("slip.gross")}</th><th className="r">{t("emp.otHour")}</th><th /></tr></thead><tbody>
                {salaries.map((s) => (
                  <tr key={s.id}><td>{fmtDate(s.effectiveFrom)}</td><td className="t r">{inr(s.basic)}</td><td className="t r">{inr(s.da)}</td><td className="t r">{inr(s.hra)}</td><td className="t r">{inr(s.conveyance)}</td><td className="t r">{inr(s.otherAllowance)}</td><td className="t r"><b>{inr(s.basic + s.da + s.hra + s.conveyance + s.otherAllowance)}</b></td><td className="t r">{inr(s.otRatePerHour)}</td><td className="r"><DeleteSalary employeeId={e.id} salaryId={s.id} from={fmtDate(s.effectiveFrom)} /></td></tr>
                ))}
              </tbody></table></div>
            )}
          </>
        )}
        {tab === "loans" && (
          loans.length === 0 ? <div className="empty"><b>{t("emp.noLoans")}</b><Link href={`/loans?employee=${e.id}`}>{t("emp.giveLoan")}</Link></div> : (
            <div className="tbl-wrap"><table className="tbl"><thead><tr><th>{t("emp.type")}</th><th className="r">{t("emp.amount")}</th><th className="r">EMI</th><th>{t("emp.from")}</th><th className="r">{t("emp.balance")}</th><th>{t("users.status")}</th></tr></thead><tbody>
              {loans.map((l) => <tr key={l.id}><td>{l.type === "LOAN" ? t("emp.loan") : t("emp.advance")}</td><td className="t r">{inr(l.amount)}</td><td className="t r">{inr(l.emi)}</td><td>{l.startMonth}</td><td className="t r">{inr(l.balance)}</td><td>{l.status === "OPEN" ? <span className="chip o">{t("emp.open")}</span> : <span className="chip">{t("emp.closed")}</span>}</td></tr>)}
            </tbody></table></div>
          )
        )}
        {tab === "leave" && <LeaveTab side={isHr ? "HR" : "ADMIN"} personId={e.id} year={year} />}
        {tab === "attendance" && (
          days.length === 0 ? <div className="empty"><b>{t("emp.noAttendance")}</b>{t("emp.noAttendanceNote")}</div> : (
            <div className="tbl-wrap"><table className="tbl"><thead><tr><th>{t("common.date")}</th><th>{t("emp.in")}</th><th>{t("emp.out")}</th><th>{t("emp.worked")}</th><th>{t("emp.overtime")}</th><th>{t("users.status")}</th></tr></thead><tbody>
              {days.map((d) => <tr key={d.date}><td>{fmtDate(d.date)}</td><td className="t">{fmtTime(d.inTime)}</td><td className="t">{fmtTime(d.outTime)}</td><td className="t">{fmtMinutes(d.workedMinutes)}</td><td className="t">{fmtMinutes(d.otMinutes)}</td><td>{d.status}</td></tr>)}
            </tbody></table></div>
          )
        )}
      </section>
    </>
  );
}
