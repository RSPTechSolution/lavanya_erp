import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { payslipsForUser } from "@/lib/payroll/run";
import { payslipsForHrRun } from "@/lib/hr/payroll";
import { inr, monthName } from "@/lib/format";
import { recalc, finalize, reopen, lock, otherDeduction } from "../actions";

const STATUS: Record<string, [string, string]> = { DRAFT: ["Draft", "chip y"], FINAL: ["Finalized", "chip"], LOCKED: ["Locked", "chip dk"] };

export default async function RunPage({ params, searchParams }: { params: Promise<{ runId: string }>; searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser();
  const { runId } = await params;
  const { error } = await searchParams;
  const isHr = user.role === "HR";
  const run = isHr
    ? await prisma.hrPayrollRun.findUnique({ where: { id: Number(runId) } })
    : await prisma.payrollRun.findUnique({ where: { id: Number(runId) } });
  if (!run) notFound();
  const slips = isHr
    ? (await payslipsForHrRun(run.id)).map((p) => ({ ...p, employeeId: p.hrEmployeeId, employee: p.hrEmployee }))
    : await payslipsForUser(user, run.id);
  const monthEnd = new Date(run.year, run.month, 0, 23, 59, 59);
  const noSalary = isHr
    ? await prisma.hrEmployee.findMany({ where: { active: true, salaries: { none: { effectiveFrom: { lte: monthEnd } } } }, select: { id: true, name: true, empCode: true } })
    : await prisma.employee.findMany({ where: { ...employeeScope(user), active: true, salaries: { none: { effectiveFrom: { lte: monthEnd } } } }, select: { id: true, name: true, empCode: true } });
  const missed = slips.filter((p) => p.warnings.includes("MISSED_PUNCH"));
  const negative = slips.filter((p) => p.warnings.includes("NEGATIVE_NET"));
  const capped = slips.filter((p) => p.warnings.includes("LOAN_CAPPED"));
  const sum = (k: keyof (typeof slips)[number]) => slips.reduce((t, p) => t + (p[k] as number), 0);
  const draft = run.status === "DRAFT";
  const [l, c] = STATUS[run.status];
  const hidden = <input type="hidden" name="runId" value={run.id} />;
  const stage = draft ? 2 : run.status === "FINAL" ? 3 : 5;
  const stages = ["Run", "Check sheet", "Finalize", "Slips & filings", "Lock"];
  return (
    <>
      <div className="ph-head">
        <div><h1>{monthName(run.year, run.month)}</h1><div className="sub"><Link href="/payroll">Payroll</Link> · <span className={c}>{l}</span> · {slips.length} employees</div></div>
        <span className="sp" />
        {draft && <form action={recalc}>{hidden}<button className="btn">Recalculate</button></form>}
        {draft && <form action={finalize}>{hidden}<button className="btn p" disabled={slips.length === 0}>Finalize month</button></form>}
        {run.status === "FINAL" && <form action={reopen}>{hidden}<button className="btn">Reopen as draft</button></form>}
        {run.status === "FINAL" && user.role === "ADMIN" && <form action={lock}>{hidden}<button className="btn dark" title="After locking, nothing in this month can change">Lock month</button></form>}
      </div>
      <section className="temper" aria-label="Month progress">
        <div><h2>Month-end</h2><p>{draft ? "Check the sheet, then finalize" : run.status === "FINAL" ? "Download slips and filings, then lock" : "Locked — read only"}</p></div>
        <div>
          <div className="stages" style={{ gridTemplateColumns: "repeat(5, 1fr)" }}>{stages.map((s, i) => <div key={s} className={`stg ${i < stage - 1 ? "done" : i === stage - 1 && run.status !== "LOCKED" ? "hot" : run.status === "LOCKED" ? "done" : ""}`} />)}</div>
          <div className="lbl" style={{ gridTemplateColumns: "repeat(5, 1fr)" }}>{stages.map((s, i) => <span key={s} className={i === stage - 1 && run.status !== "LOCKED" ? "hot" : ""}><b>{s}</b></span>)}</div>
        </div>
      </section>
      {error && <div className="notice err">{error}</div>}
      {draft && missed.length > 0 && <div className="notice warn">{missed.length} employee{missed.length > 1 ? "s have" : " has"} missed punches this month. Those days are unpaid until fixed in <Link href="/attendance/exceptions">Exceptions</Link>; then press Recalculate.</div>}
      {noSalary.length > 0 && <div className="notice warn">No salary set, so not in this run: {noSalary.map((e, i) => <span key={e.id}>{i ? ", " : ""}<Link href={`/employees/${e.id}?tab=salary`}>{e.name}</Link></span>)}.</div>}
      {negative.length > 0 && <div className="notice err">Deductions are larger than pay for: {negative.map((p) => p.employee.name).join(", ")}. Net pay was set to ₹0; reduce their loan EMI or other deduction.</div>}
      {capped.length > 0 && <div className="notice warn">Pay this month does not cover the full loan or advance EMI for: {capped.map((p) => p.employee.name).join(", ")}. Only what the pay covers is recovered; the rest stays on the loan balance.</div>}
      {!draft && (
        <section className="panel"><div className="panel-h"><h2>Downloads</h2><span className="m">Made from this month&apos;s finalized figures</span>
          <div className="r">
            <a className="btn sm" href={`/api/payroll/${run.id}/sheet.xlsx`}>Salary sheet (Excel)</a>
            <a className="btn sm" href={`/api/payroll/${run.id}/slips.pdf`}>All salary slips (PDF)</a>
            <a className="btn sm" href={`/api/payroll/${run.id}/ecr.txt`}>PF ECR file</a>
            <a className="btn sm" href={`/api/payroll/${run.id}/esi.xlsx`}>ESI upload file</a>
            <a className="btn sm" href={`/api/reports/attendance?month=${run.year}-${String(run.month).padStart(2, "0")}`}>Attendance register</a>
          </div></div></section>
      )}
      <section className="panel">
        <div className="panel-h"><h2>Salary sheet</h2><span className="m">{draft ? "Other deductions can be edited until you finalize" : "Read only"}</span></div>
        {slips.length === 0 ? <div className="empty"><b>No payslips</b>Add salaries to employees, then Recalculate.</div> : (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>Code</th><th>Employee</th><th className="r">Paid days</th><th className="r">Gross</th><th className="r">OT</th><th className="r">PF</th><th className="r">ESI</th><th className="r">LWF</th><th className="r">Loan</th><th className="r">Advance</th><th className="r">Other</th><th className="r">Net pay</th><th></th></tr></thead>
            <tbody>{slips.map((p) => (
              <tr key={p.id}>
                <td><span className="code">{p.employee.empCode}</span></td>
                <td>{p.employee.name}{p.warnings.includes("MISSED_PUNCH") && <span className="chip o" style={{ marginLeft: 6 }}>Missed punch</span>}</td>
                <td className="t r">{p.paidDays} / {p.daysInMonth}</td><td className="t r">{inr(p.gross)}</td><td className="t r">{p.otPay ? inr(p.otPay) : "—"}</td>
                <td className="t r">{inr(p.pfEmployee)}</td><td className="t r">{p.esiEmployee ? inr(p.esiEmployee) : "—"}</td><td className="t r">{inr(p.lwfEmployee)}</td>
                <td className="t r">{p.loanDeduction ? inr(p.loanDeduction) : "—"}</td><td className="t r">{p.advanceDeduction ? inr(p.advanceDeduction) : "—"}</td>
                <td className="t r">{draft ? (
                  <form action={otherDeduction} style={{ display: "inline-flex", gap: 4 }}>{hidden}<input type="hidden" name="employeeId" value={p.employeeId} />
                    <input className="input sm" name="amount" type="number" min={0} defaultValue={p.otherDeduction} style={{ width: 80, textAlign: "right" }} aria-label={`Other deduction for ${p.employee.name}`} /><button className="btn sm">Set</button></form>
                ) : p.otherDeduction ? inr(p.otherDeduction) : "—"}</td>
                <td className="t r"><b>{inr(p.netPay)}</b></td>
                <td>{!draft && <a className="btn sm" href={`/api/payroll/${run.id}/slip-${p.employeeId}.pdf`}>Slip</a>}</td>
              </tr>
            ))}</tbody>
            <tfoot><tr><td></td><td>Total</td><td></td><td className="t r">{inr(sum("gross"))}</td><td className="t r">{inr(sum("otPay"))}</td><td className="t r">{inr(sum("pfEmployee"))}</td><td className="t r">{inr(sum("esiEmployee"))}</td><td className="t r">{inr(sum("lwfEmployee"))}</td><td className="t r">{inr(sum("loanDeduction"))}</td><td className="t r">{inr(sum("advanceDeduction"))}</td><td className="t r">{inr(sum("otherDeduction"))}</td><td className="t r">{inr(sum("netPay"))}</td><td></td></tr></tfoot>
          </table></div>
        )}
      </section>
      <section className="panel">
        <div className="panel-h"><h2>Employer contributions</h2></div>
        <div className="panel-b" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 18 }}>
          <div><div className="muted">EPF (3.67%)</div><div className="big n" style={{ fontSize: 24 }}>{inr(sum("pfEmployerEpf"))}</div></div>
          <div><div className="muted">EPS (8.33%)</div><div className="big n" style={{ fontSize: 24 }}>{inr(sum("eps"))}</div></div>
          <div><div className="muted">ESI (3.25%)</div><div className="big n" style={{ fontSize: 24 }}>{inr(sum("esiEmployer"))}</div></div>
          <div><div className="muted">LWF (employer)</div><div className="big n" style={{ fontSize: 24 }}>{inr(sum("lwfEmployer"))}</div></div>
        </div>
      </section>
    </>
  );
}
