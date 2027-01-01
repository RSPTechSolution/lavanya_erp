import { DateField } from "@/components/DateField";
import { Submit } from "@/components/Submit";
import Link from "@/components/Link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { inr, ymd } from "@/lib/format";
import { runMonth } from "./actions";
import { getT } from "@/i18n/server";
import { monthIn } from "@/i18n";

const STATUS_CHIP: Record<string, string> = { DRAFT: "chip y", FINAL: "chip", LOCKED: "chip dk" };

export default async function PayrollPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser();
  const { lang, t } = await getT();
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
        <div><h1>{t("nav.payroll")}</h1><div className="sub">{t("pay.sub")}</div></div>
        <span className="sp" />
        <form action={runMonth} className="toolbar">
          <DateField kind="month" name="month" defaultValue={defMonth} required style={{ width: 170 }} aria-label={t("pay.month")} />
          <Submit className="btn p">{t("pay.run")}</Submit>
        </form>
      </div>
      {error && <div className="notice err">{error}</div>}
      <section className="panel">
        <div className="panel-h"><h2>{t("pay.months")}</h2></div>
        {runs.length === 0 ? <div className="empty"><b>{t("pay.noRun")}</b>{t("pay.noRunNote")}</div> : (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>{t("pay.month")}</th><th>{t("pay.status")}</th><th className="r">{t("pay.employees")}</th><th className="r">{t("slip.gross")}</th><th className="r">{t("pay.pfEmployee")}</th><th className="r">{t("pay.esiEmployee")}</th><th className="r">{t("slip.netPay")}</th><th></th></tr></thead>
            <tbody>{runs.map((r) => {
              const sum = (k: "gross" | "netPay" | "pfEmployee" | "esiEmployee") => r.payslips.reduce((s, p) => s + p[k], 0);
              const c = STATUS_CHIP[r.status];
              const l = t(`pay.${r.status as "DRAFT" | "FINAL" | "LOCKED"}`);
              return (
                <tr key={r.id}>
                  <td><Link className="row-link" href={`/payroll/${r.id}`}>{monthIn(lang, r.year, r.month)}</Link></td>
                  <td><span className={c}>{l}</span></td><td className="t r">{r.payslips.length}</td>
                  <td className="t r">{inr(sum("gross"))}</td><td className="t r">{inr(sum("pfEmployee"))}</td><td className="t r">{inr(sum("esiEmployee"))}</td><td className="t r"><b>{inr(sum("netPay"))}</b></td>
                  <td className="r"><Link className="btn sm" href={`/payroll/${r.id}`}>{t("pay.open")}</Link></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
