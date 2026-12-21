import Link from "@/components/Link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { inr } from "@/lib/format";
import { getT } from "@/i18n/server";
import { monthIn } from "@/i18n";

export default async function FilingsPage() {
  const user = await requireUser();
  const { lang, t } = await getT();
  const scope = employeeScope(user);
  const [runs, noUan, noIp] =
    user.role === "HR"
      ? await Promise.all([
          prisma.hrPayrollRun.findMany({ where: { status: { in: ["FINAL", "LOCKED"] } }, orderBy: [{ year: "desc" }, { month: "desc" }], include: { payslips: true } }),
          prisma.hrEmployee.findMany({ where: { active: true, pfApplicable: true, OR: [{ uan: null }, { uan: "" }] }, select: { id: true, name: true, empCode: true } }),
          prisma.hrEmployee.findMany({ where: { active: true, esiApplicable: true, OR: [{ esiIp: null }, { esiIp: "" }] }, select: { id: true, name: true, empCode: true } }),
        ])
      : await Promise.all([
          prisma.payrollRun.findMany({ where: { status: { in: ["FINAL", "LOCKED"] } }, orderBy: [{ year: "desc" }, { month: "desc" }], include: { payslips: { where: { employee: scope } } } }),
          prisma.employee.findMany({ where: { ...scope, active: true, pfApplicable: true, OR: [{ uan: null }, { uan: "" }] }, select: { id: true, name: true, empCode: true } }),
          prisma.employee.findMany({ where: { ...scope, active: true, esiApplicable: true, OR: [{ esiIp: null }, { esiIp: "" }] }, select: { id: true, name: true, empCode: true } }),
        ]);
  return (
    <>
      <div className="ph-head"><div><h1>{t("fil.title")}</h1><div className="sub">{t("fil.sub")}</div></div></div>
      {(noUan.length > 0 || noIp.length > 0) && (
        <section className="panel"><div className="panel-h"><h2>{t("fil.fixBefore")}</h2></div>
          <div className="panel-b" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
            <div><b>{t("fil.missingUan", { n: noUan.length })}</b><div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 6 }}>{noUan.map((e) => <Link key={e.id} className="chip o" href={`/employees/${e.id}?tab=statutory`}>{e.empCode} {e.name}</Link>)}{noUan.length === 0 && <span className="muted">{t("fil.none")}</span>}</div></div>
            <div><b>{t("fil.missingIp", { n: noIp.length })}</b><div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 6 }}>{noIp.map((e) => <Link key={e.id} className="chip o" href={`/employees/${e.id}?tab=statutory`}>{e.empCode} {e.name}</Link>)}{noIp.length === 0 && <span className="muted">{t("fil.none")}</span>}</div></div>
          </div></section>
      )}
      <section className="panel">
        <div className="panel-h"><h2>{t("pay.months")}</h2><span className="m">{t("fil.due")}</span></div>
        {runs.length === 0 ? <div className="empty"><b>{t("fil.noFinal")}</b><Link href="/payroll">{t("fil.runFinalize")}</Link> {t("fil.toGetFiles")}</div> : (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>{t("pay.month")}</th><th className="r">{t("fil.pfMembers")}</th><th className="r">{t("fil.pfTotal")}</th><th className="r">{t("fil.esiMembers")}</th><th className="r">{t("fil.esiTotal")}</th><th className="r">LWF</th><th>{t("fil.files")}</th></tr></thead>
            <tbody>{runs.map((r) => {
              const pf = r.payslips.filter((p) => p.pfWage > 0);
              const esi = r.payslips.filter((p) => p.esiWage > 0);
              const s = (k: "pfEmployee" | "eps" | "pfEmployerEpf" | "esiEmployee" | "esiEmployer" | "lwfEmployee" | "lwfEmployer") => r.payslips.reduce((a, p) => a + p[k], 0);
              return (
                <tr key={r.id}>
                  <td><Link className="row-link" href={`/payroll/${r.id}`}>{monthIn(lang, r.year, r.month)}</Link> {r.status === "LOCKED" && <span className="chip dk">{t("pay.LOCKED")}</span>}</td>
                  <td className="t r">{pf.length}</td><td className="t r">{inr(s("pfEmployee") + s("eps") + s("pfEmployerEpf"))}</td>
                  <td className="t r">{esi.length}</td><td className="t r">{inr(s("esiEmployee") + s("esiEmployer"))}</td><td className="t r">{inr(s("lwfEmployee") + s("lwfEmployer"))}</td>
                  <td><div style={{ display: "flex", gap: 6 }}><a className="btn sm" href={`/api/payroll/${r.id}/ecr.txt`}>ECR</a><a className="btn sm" href={`/api/payroll/${r.id}/esi.xlsx`}>ESI</a><a className="btn sm" href={`/api/payroll/${r.id}/sheet.xlsx`}>{t("fil.sheet")}</a></div></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
