import { revalidatePath } from "next/cache";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { employeeScope, getEmployeeForUser, getHrEmployeeForUser } from "@/lib/access";
import { audit } from "@/lib/audit";
import { inr, monthName, ymd } from "@/lib/format";

async function addLoan(form: FormData) {
  "use server";
  const user = await requireUser();
  const employeeId = Number(form.get("employeeId"));
  const type = form.get("type") === "ADVANCE" ? "ADVANCE" : "LOAN";
  const amount = Number(form.get("amount"));
  const emi = type === "ADVANCE" && !Number(form.get("emi")) ? amount : Number(form.get("emi"));
  const startMonth = String(form.get("startMonth"));
  if (!(amount > 0) || !(emi > 0) || !/^\d{4}-\d{2}$/.test(startMonth)) return;

  if (user.role === "HR") {
    await getHrEmployeeForUser(user, employeeId);
    const l = await prisma.hrLoan.create({
      data: { hrEmployeeId: employeeId, type, amount, emi: Math.min(emi, amount), startMonth, balance: amount, remarks: String(form.get("remarks") ?? "") || null },
    });
    await audit(user.id, "HrLoan", l.id, "CREATE", { hrEmployeeId: employeeId, type, amount, emi, startMonth });
    revalidatePath("/loans");
    return;
  }

  await getEmployeeForUser(user, employeeId);
  const l = await prisma.loan.create({ data: { employeeId, type, amount, emi: Math.min(emi, amount), startMonth, balance: amount, remarks: String(form.get("remarks") ?? "") || null } });
  await audit(user.id, "Loan", l.id, "CREATE", { employeeId, type, amount, emi, startMonth });
  revalidatePath("/loans");
}

async function closeLoan(form: FormData) {
  "use server";
  const user = await requireUser();
  const id = Number(form.get("id"));
  if (user.role === "HR") {
    const l = await prisma.hrLoan.findUniqueOrThrow({ where: { id } });
    await getHrEmployeeForUser(user, l.hrEmployeeId);
    await prisma.hrLoan.update({ where: { id }, data: { status: "CLOSED" } });
    await audit(user.id, "HrLoan", id, "UPDATE", { status: "CLOSED", balanceWrittenOff: l.balance });
    revalidatePath("/loans");
    return;
  }
  const l = await prisma.loan.findUniqueOrThrow({ where: { id } });
  await getEmployeeForUser(user, l.employeeId);
  await prisma.loan.update({ where: { id }, data: { status: "CLOSED" } });
  await audit(user.id, "Loan", id, "UPDATE", { status: "CLOSED", balanceWrittenOff: l.balance });
  revalidatePath("/loans");
}

export default async function LoansPage({ searchParams }: { searchParams: Promise<{ employee?: string; show?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const show = sp.show ?? "open";
  const [employees, loans] = await (async () => {
    if (user.role === "HR") {
      const [emps, ls] = await Promise.all([
        prisma.hrEmployee.findMany({ where: { active: true }, orderBy: { empCode: "asc" }, select: { id: true, empCode: true, name: true } }),
        prisma.hrLoan.findMany({ where: show === "open" ? { status: "OPEN" } : {}, include: { hrEmployee: true, repayments: true, skips: { orderBy: { month: "asc" } } }, orderBy: { createdAt: "desc" } }),
      ]);
      return [emps, ls.map((l) => ({ ...l, employeeId: l.hrEmployeeId, employee: l.hrEmployee }))] as const;
    }
    return Promise.all([
      prisma.employee.findMany({ where: { ...employeeScope(user), active: true }, orderBy: { empCode: "asc" }, select: { id: true, empCode: true, name: true } }),
      prisma.loan.findMany({ where: { employee: employeeScope(user), ...(show === "open" ? { status: "OPEN" } : {}) }, include: { employee: true, repayments: true, skips: { orderBy: { month: "asc" } } }, orderBy: { createdAt: "desc" } }),
    ]);
  })();
  const outstanding = loans.filter((l) => l.status === "OPEN").reduce((t, l) => t + l.balance, 0);
  const thisMonth = ymd(new Date()).slice(0, 7);
  return (
    <>
      <div className="ph-head"><div><h1>Loans &amp; advances</h1><div className="sub">EMIs are deducted when a month&apos;s payroll is finalized · outstanding {inr(outstanding)}</div></div></div>
      <div className="grid-main">
        <section className="panel">
          <div className="panel-h"><h2>{show === "open" ? "Open" : "All"}</h2>
            <div className="r seg"><Link className={show === "open" ? "on" : ""} href="?show=open">Open</Link><Link className={show === "all" ? "on" : ""} href="?show=all">All</Link></div></div>
          {loans.length === 0 ? <div className="empty"><b>No {show === "open" ? "open " : ""}loans or advances</b>Use the form to give one.</div> : (
            <div className="tbl-wrap"><table className="tbl">
              <thead><tr><th>Employee</th><th>Type</th><th className="r">Amount</th><th className="r">EMI</th><th>From</th><th className="r">Recovered</th><th className="r">Balance</th><th>Status</th><th></th></tr></thead>
              <tbody>{loans.map((l) => (
                <tr key={l.id}>
                  <td><span className="code">{l.employee.empCode}</span> <Link className="row-link" href={`/employees/${l.employeeId}?tab=loans`}>{l.employee.name}</Link></td>
                  <td>{l.type === "LOAN" ? "Loan" : "Advance"}</td><td className="t r">{inr(l.amount)}</td><td className="t r">{inr(l.emi)}</td><td>{l.startMonth}{l.skips.length > 0 && <div className="muted" style={{ fontSize: 12 }}>Skipped: {l.skips.map((k) => monthName(Number(k.month.slice(0, 4)), Number(k.month.slice(5, 7)))).join(", ")}</div>}</td>
                  <td className="t r">{inr(l.repayments.reduce((t, r) => t + r.amount, 0))}</td><td className="t r"><b>{inr(l.balance)}</b></td>
                  <td>{l.status === "OPEN" ? <span className="chip o">Open</span> : <span className="chip">Closed</span>}</td>
                  <td className="r">{l.status === "OPEN" && <form action={closeLoan}><input type="hidden" name="id" value={l.id} /><button className="btn sm danger" title="Stop deducting; the remaining balance is written off">Close</button></form>}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </section>
        <section className="panel">
          <div className="panel-h"><h2>Give a loan or advance</h2></div>
          <form action={addLoan} className="panel-b" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="field"><label htmlFor="l-emp">Employee</label><select className="select" id="l-emp" name="employeeId" defaultValue={sp.employee ?? ""} required><option value="" disabled>Choose…</option>{employees.map((e) => <option key={e.id} value={e.id}>{e.empCode} · {e.name}</option>)}</select></div>
            <div className="field"><label htmlFor="l-type">Type</label><select className="select" id="l-type" name="type"><option value="LOAN">Loan (monthly EMI)</option><option value="ADVANCE">Advance (recovered in one go unless EMI set)</option></select></div>
            <div className="field"><label htmlFor="l-amt">Amount (₹)</label><input className="input" id="l-amt" name="amount" type="number" min={1} required /></div>
            <div className="field"><label htmlFor="l-emi">Monthly EMI (₹)</label><input className="input" id="l-emi" name="emi" type="number" min={0} placeholder="For advances, leave empty to recover fully" /></div>
            <div className="field"><label htmlFor="l-start">First deduction month</label><input className="input" id="l-start" name="startMonth" type="month" defaultValue={thisMonth} required /></div>
            <div className="field"><label htmlFor="l-rem">Note</label><input className="input" id="l-rem" name="remarks" /></div>
            <button className="btn p" style={{ justifyContent: "center" }}>Save</button>
          </form>
        </section>
      </div>
    </>
  );
}
