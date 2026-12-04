import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getEmployeeForUser, getHrEmployeeForUser } from "@/lib/access";
import { getHrAttendanceDays } from "@/lib/hr/attendance";
import { inr, fmtDate, fmtTime, fmtMinutes } from "@/lib/format";
import { EmployeeForm } from "../EmployeeForm";
import { SalaryForm } from "../SalaryForm";

const TABS = [
  ["personal", "Personal"],
  ["statutory", "PF / ESI"],
  ["bank", "Bank"],
  ["salary", "Salary"],
  ["loans", "Loans"],
  ["attendance", "Attendance"],
] as const;

export default async function EmployeePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const { tab = "personal" } = await searchParams;
  const isHr = user.role === "HR";

  const [e, shifts, salaries, loans, days] = await (async () => {
    if (isHr) {
      const hrEmp = await getHrEmployeeForUser(user, Number(id));
      const [sh, sal, ln, d] = await Promise.all([
        prisma.shift.findMany({ select: { id: true, name: true } }),
        prisma.hrSalaryStructure.findMany({ where: { hrEmployeeId: hrEmp.id }, orderBy: { effectiveFrom: "desc" } }),
        prisma.hrLoan.findMany({ where: { hrEmployeeId: hrEmp.id }, orderBy: { createdAt: "desc" } }),
        getHrAttendanceDays([hrEmp]).then((all) => all.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 31)),
      ]);
      return [hrEmp, sh, sal, ln, d] as const;
    }
    const emp = await getEmployeeForUser(user, Number(id));
    const [sh, sal, ln, d] = await Promise.all([
      prisma.shift.findMany({ select: { id: true, name: true } }),
      prisma.salaryStructure.findMany({ where: { employeeId: emp.id }, orderBy: { effectiveFrom: "desc" } }),
      prisma.loan.findMany({ where: { employeeId: emp.id }, orderBy: { createdAt: "desc" } }),
      prisma.attendanceDay.findMany({ where: { employeeId: emp.id }, orderBy: { date: "desc" }, take: 31 }),
    ]);
    return [emp, sh, sal, ln, d] as const;
  })();
  const cur = salaries[0];
  const formTab = tab === "personal" || tab === "statutory" || tab === "bank";
  return (
    <>
      <div className="ph-head">
        <div>
          <h1>{e.name}</h1>
          <div className="sub"><Link href="/employees">Employees</Link> · <span className="code">{e.empCode}</span> · {e.department ?? "No department"} {e.active ? "" : "· Left"}</div>
        </div>
        <span className="sp" />
        {e.pfEsiCovered ? <span className="chip">PF/ESI covered</span> : <span className="chip g">Not covered</span>}
        {cur && <span className="chip dk">Gross {inr(cur.basic + cur.da + cur.hra + cur.conveyance + cur.otherAllowance)}</span>}
      </div>
      <section className="panel">
        <nav className="tabs">{TABS.map(([k, l]) => <Link key={k} href={`?tab=${k}`} className={tab === k ? "on" : ""}>{l}</Link>)}</nav>
        {formTab && <EmployeeForm employee={e as unknown as Record<string, unknown> & { id: number }} shifts={shifts} role={user.role} section={tab as "personal"} />}
        {tab === "salary" && (
          <>
            <SalaryForm employeeId={e.id} current={cur ? { basic: cur.basic, da: cur.da, hra: cur.hra, conveyance: cur.conveyance, otherAllowance: cur.otherAllowance, otRatePerHour: cur.otRatePerHour } : undefined} />
            <div className="panel-h"><h3>Salary history</h3><span className="m">Each change is kept; payroll uses the one in force for that month.</span></div>
            {salaries.length === 0 ? <div className="empty"><b>No salary set</b>Payroll will skip this employee until a salary is saved above.</div> : (
              <div className="tbl-wrap"><table className="tbl"><thead><tr><th>From</th><th className="r">Basic</th><th className="r">DA</th><th className="r">HRA</th><th className="r">Conveyance</th><th className="r">Other</th><th className="r">Gross</th><th className="r">OT / hour</th></tr></thead><tbody>
                {salaries.map((s) => (
                  <tr key={s.id}><td>{fmtDate(s.effectiveFrom)}</td><td className="t r">{inr(s.basic)}</td><td className="t r">{inr(s.da)}</td><td className="t r">{inr(s.hra)}</td><td className="t r">{inr(s.conveyance)}</td><td className="t r">{inr(s.otherAllowance)}</td><td className="t r"><b>{inr(s.basic + s.da + s.hra + s.conveyance + s.otherAllowance)}</b></td><td className="t r">{inr(s.otRatePerHour)}</td></tr>
                ))}
              </tbody></table></div>
            )}
          </>
        )}
        {tab === "loans" && (
          loans.length === 0 ? <div className="empty"><b>No loans or advances</b><Link href={`/loans?employee=${e.id}`}>Give a loan or advance</Link></div> : (
            <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Type</th><th className="r">Amount</th><th className="r">EMI</th><th>From</th><th className="r">Balance</th><th>Status</th></tr></thead><tbody>
              {loans.map((l) => <tr key={l.id}><td>{l.type === "LOAN" ? "Loan" : "Advance"}</td><td className="t r">{inr(l.amount)}</td><td className="t r">{inr(l.emi)}</td><td>{l.startMonth}</td><td className="t r">{inr(l.balance)}</td><td>{l.status === "OPEN" ? <span className="chip o">Open</span> : <span className="chip">Closed</span>}</td></tr>)}
            </tbody></table></div>
          )
        )}
        {tab === "attendance" && (
          days.length === 0 ? <div className="empty"><b>No attendance yet</b>Punches from the eSSL machine or manual entries will show here.</div> : (
            <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Date</th><th>In</th><th>Out</th><th>Worked</th><th>Overtime</th><th>Status</th></tr></thead><tbody>
              {days.map((d) => <tr key={d.date}><td>{fmtDate(d.date)}</td><td className="t">{fmtTime(d.inTime)}</td><td className="t">{fmtTime(d.outTime)}</td><td className="t">{fmtMinutes(d.workedMinutes)}</td><td className="t">{fmtMinutes(d.otMinutes)}</td><td>{d.status}</td></tr>)}
            </tbody></table></div>
          )
        )}
      </section>
    </>
  );
}
