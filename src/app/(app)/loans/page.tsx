import { EmployeePicker } from "@/components/EmployeePicker";
import { DateField } from "@/components/DateField";
import { Submit } from "@/components/Submit";
import { revalidatePath } from "next/cache";
import Link from "@/components/Link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { employeeScope, getEmployeeForUser, getHrEmployeeForUser } from "@/lib/access";
import { audit } from "@/lib/audit";
import { inr, ymd } from "@/lib/format";
import { getT } from "@/i18n/server";
import { monthIn } from "@/i18n";
import { loadTermsFor, personIn } from "@/lib/names/display";
import { sortByCode } from "@/lib/empCode";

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
  const { lang, t } = await getT();
  const sp = await searchParams;
  const show = sp.show ?? "open";
  const [employeesRaw, loansRaw] = await (async () => {
    if (user.role === "HR") {
      const [emps, ls] = await Promise.all([
        prisma.hrEmployee.findMany({ where: { active: true }, orderBy: { empCode: "asc" }, select: { id: true, empCode: true, name: true, nameHi: true, namePa: true, department: true } }).then((r) => sortByCode(r)),
        prisma.hrLoan.findMany({ where: show === "open" ? { status: "OPEN" } : {}, include: { hrEmployee: true, repayments: true, skips: { orderBy: { month: "asc" } } }, orderBy: { createdAt: "desc" } }),
      ]);
      return [emps, ls.map((l) => ({ ...l, employeeId: l.hrEmployeeId, employee: l.hrEmployee }))] as const;
    }
    return Promise.all([
      prisma.employee.findMany({ where: { ...employeeScope(user), active: true }, orderBy: { empCode: "asc" }, select: { id: true, empCode: true, name: true, nameHi: true, namePa: true, department: true } }).then((r) => sortByCode(r)),
      prisma.loan.findMany({ where: { employee: employeeScope(user), ...(show === "open" ? { status: "OPEN" } : {}) }, include: { employee: true, repayments: true, skips: { orderBy: { month: "asc" } } }, orderBy: { createdAt: "desc" } }),
    ]);
  })();
  const terms = await loadTermsFor(lang);
  const employees = employeesRaw.map((e) => personIn(lang, e, terms));
  // English name kept as a second search word when the name is shown in Hindi or Punjabi.
  const people = employees.map((e, i) => ({ id: e.id, code: e.empCode, name: e.name, alt: employeesRaw[i].name, sub: e.department ?? undefined }));
  const loans = loansRaw.map((l) => ({ ...l, employee: personIn(lang, l.employee, terms) }));
  const outstanding = loans.filter((l) => l.status === "OPEN").reduce((a, l) => a + l.balance, 0);
  const thisMonth = ymd(new Date()).slice(0, 7);
  return (
    <>
      <div className="ph-head"><div><h1>{t("loan.title")}</h1><div className="sub">{t("loan.sub", { amount: inr(outstanding) })}</div></div></div>
      <div className="grid-main">
        <section className="panel">
          <div className="panel-h"><h2>{show === "open" ? t("loan.open") : t("loan.all")}</h2>
            <div className="r seg"><Link className={show === "open" ? "on" : ""} href="?show=open">{t("loan.open")}</Link><Link className={show === "all" ? "on" : ""} href="?show=all">{t("loan.all")}</Link></div></div>
          {loans.length === 0 ? <div className="empty"><b>{show === "open" ? t("loan.noneOpen") : t("emp.noLoans")}</b>{t("loan.useForm")}</div> : (
            <div className="tbl-wrap"><table className="tbl">
              <thead><tr><th>{t("att.employee")}</th><th>{t("emp.type")}</th><th className="r">{t("emp.amount")}</th><th className="r">EMI</th><th>{t("emp.from")}</th><th className="r">{t("loan.recovered")}</th><th className="r">{t("emp.balance")}</th><th>{t("users.status")}</th><th></th></tr></thead>
              <tbody>{loans.map((l) => (
                <tr key={l.id}>
                  <td><span className="code">{l.employee.empCode}</span> <Link className="row-link" href={`/employees/${l.employeeId}?tab=loans`}>{l.employee.name}</Link></td>
                  <td>{l.type === "LOAN" ? t("emp.loan") : t("emp.advance")}</td><td className="t r">{inr(l.amount)}</td><td className="t r">{inr(l.emi)}</td><td>{l.startMonth}{l.skips.length > 0 && <div className="muted" style={{ fontSize: 12 }}>{t("loan.skippedList", { months: l.skips.map((k) => monthIn(lang, Number(k.month.slice(0, 4)), Number(k.month.slice(5, 7)))).join(", ") })}</div>}</td>
                  <td className="t r">{inr(l.repayments.reduce((a, r) => a + r.amount, 0))}</td><td className="t r"><b>{inr(l.balance)}</b></td>
                  <td>{l.status === "OPEN" ? <span className="chip o">{t("emp.open")}</span> : <span className="chip">{t("emp.closed")}</span>}</td>
                  <td className="r">{l.status === "OPEN" && <form action={closeLoan}><input type="hidden" name="id" value={l.id} /><Submit className="btn sm danger" title={t("loan.closeTitle")}>{t("loan.close")}</Submit></form>}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </section>
        <section className="panel">
          <div className="panel-h"><h2>{t("emp.giveLoan")}</h2></div>
          <form action={addLoan} className="panel-b" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="field"><label htmlFor="l-emp">{t("att.employee")}</label><EmployeePicker id="l-emp" name="employeeId" people={people} defaultValue={sp.employee} required placeholder={t("pick.placeholder")} /></div>
            <div className="field"><label htmlFor="l-type">{t("emp.type")}</label><select className="select" id="l-type" name="type"><option value="LOAN">{t("loan.typeLoan")}</option><option value="ADVANCE">{t("loan.typeAdvance")}</option></select></div>
            <div className="field"><label htmlFor="l-amt">{t("loan.amount")}</label><input className="input" id="l-amt" name="amount" type="number" min={1} required /></div>
            <div className="field"><label htmlFor="l-emi">{t("loan.emi")}</label><input className="input" id="l-emi" name="emi" type="number" min={0} placeholder={t("loan.emiHint")} /></div>
            <div className="field"><label htmlFor="l-start">{t("loan.firstMonth")}</label><DateField kind="month" id="l-start" name="startMonth" defaultValue={thisMonth} required /></div>
            <div className="field"><label htmlFor="l-rem">{t("att.note")}</label><input className="input" id="l-rem" name="remarks" /></div>
            <Submit className="btn p" style={{ justifyContent: "center" }}>{t("common.save")}</Submit>
          </form>
        </section>
      </div>
    </>
  );
}
