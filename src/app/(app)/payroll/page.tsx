import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { inr, monthName, ymd } from "@/lib/format";
import { runMonth } from "./actions";

const STATUS: Record<string, [string, string]> = { DRAFT: ["Draft", "chip y"], FINAL: ["Finalized", "chip"], LOCKED: ["Locked", "chip dk"] };

export default async function PayrollPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser();
  const { error } = await searchParams;
  const runs =
    user.role === "HR"
      ? await prisma.hrPayrollRun.findMany({
          orderBy: [{ year: "desc" }, { month: "desc" }],
          include: { payslips: { select: { gross: true, netPay: true, pfEmployee: true, esiEmployee: true } } },
        })
      : await prisma.payrollRun.findMany({
          orderBy: [{ year: "desc" }, { month: "desc" }],
          include: { payslips: { where: { employee: employeeScope(user) }, select: { gross: true, netPay: true, pfEmployee: true, esiEmployee: true } } },
        });
  const now = new Date();
  const last = new Date(now.getFullYear(), now.getMonth() - (now.getDate() < 20 ? 1 : 0), 1);
  const defMonth = ymd(last).slice(0, 7);
  return (
    <>
      <div className="ph-head">
        <div><h1>Payroll</h1><div className="sub">Run a month, check the salary sheet, finalize, then lock</div></div>
        <span className="sp" />
        <form action={runMonth} className="toolbar">
          <input className="input" type="month" name="month" defaultValue={defMonth} required style={{ width: 170 }} aria-label="Month" />
          <button className="btn p">Run payroll</button>
        </form>
      </div>
      {error && <div className="notice err">{error}</div>}
      <section className="panel">
        <div className="panel-h"><h2>Months</h2></div>
        {runs.length === 0 ? <div className="empty"><b>No payroll run yet</b>Pick a month above and press Run payroll. You can recalculate a draft as often as you like.</div> : (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>Month</th><th>Status</th><th className="r">Employees</th><th className="r">Gross</th><th className="r">PF (employee)</th><th className="r">ESI (employee)</th><th className="r">Net pay</th><th></th></tr></thead>
            <tbody>{runs.map((r) => {
              const t = (k: "gross" | "netPay" | "pfEmployee" | "esiEmployee") => r.payslips.reduce((s, p) => s + p[k], 0);
              const [l, c] = STATUS[r.status];
              return (
                <tr key={r.id}>
                  <td><Link className="row-link" href={`/payroll/${r.id}`}>{monthName(r.year, r.month)}</Link></td>
                  <td><span className={c}>{l}</span></td><td className="t r">{r.payslips.length}</td>
                  <td className="t r">{inr(t("gross"))}</td><td className="t r">{inr(t("pfEmployee"))}</td><td className="t r">{inr(t("esiEmployee"))}</td><td className="t r"><b>{inr(t("netPay"))}</b></td>
                  <td className="r"><Link className="btn sm" href={`/payroll/${r.id}`}>Open</Link></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
