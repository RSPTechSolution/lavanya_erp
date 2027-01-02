import { Submit } from "@/components/Submit";
import Link from "@/components/Link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { generateEmployeesAction, fillMissingNamesAction } from "./actions";
import { DeleteEmployee } from "./DeleteEmployee";
import { SelectAll, BulkDeleteBar } from "./BulkDelete";
import { loadTermsFor, personIn } from "@/lib/names/display";
import { getT } from "@/i18n/server";
import { newestSalaryFirst } from "@/lib/payroll/salary";
import { ListView } from "@/components/list/ListView";
import type { ListRow } from "@/lib/ui/list";
import { FlashToast } from "@/components/FlashToast";
import { sortByCode } from "@/lib/empCode";

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<{ bulk?: string; n?: string; v?: string; q?: string; dept?: string; page?: string; per?: string; show?: string; named?: string; deleted?: string; code?: string; removed?: string; kept?: string; generated?: string; skipped?: string; eligible?: string; loans?: string; closed?: string; check?: string }>;
}) {
  const user = await requireUser();
  const { lang, t } = await getT();
  const { bulk, n: bulkN, v: bulkV, q = "", dept, page, per, show = "active", named, deleted, code, removed, kept, generated, skipped, eligible, loans, closed, check } = await searchParams;
  const isHr = user.role === "HR";

  const statusFilter = show === "active" ? { active: true } : show === "left" ? { active: false } : {};
  // Search happens in the list on screen; an old ?q= link opens with that search typed in.
  const searchFilter = {};

  const [loaded, counts] = isHr
    ? await Promise.all([
        prisma.hrEmployee.findMany({
          where: { ...statusFilter, ...searchFilter },
          orderBy: { empCode: "asc" },
          include: { salaries: { orderBy: newestSalaryFirst, take: 1 } },
        }).then((r) => sortByCode(r)),
        prisma.hrEmployee.groupBy({ by: ["active"], _count: true }),
      ])
    : await Promise.all([
        prisma.employee.findMany({
          where: { ...employeeScope(user), ...statusFilter, ...searchFilter },
          orderBy: { empCode: "asc" },
          include: { salaries: { orderBy: newestSalaryFirst, take: 1 } },
        }).then((r) => sortByCode(r)),
        prisma.employee.groupBy({ by: ["active"], where: employeeScope(user), _count: true }),
      ]);

  // Names and departments in the screen's language; search and order stay on the English.
  const terms = await loadTermsFor(lang);
  const employees = loaded.map((e) => personIn(lang, e, terms));
  const active = counts.find((c) => c.active)?._count ?? 0;
  const left = counts.find((c) => !c.active)?._count ?? 0;
  const englishOf = new Map(loaded.map((e) => [e.id, e]));
  const list: ListRow[] = employees.map((e) => ({
    id: e.id,
    text: [e.empCode, e.name, englishOf.get(e.id)?.name ?? "", e.department ?? "", englishOf.get(e.id)?.department ?? "", e.designation ?? ""].join(" ").toLowerCase(),
    dept: e.department ?? "",
    tags: [],
  }));
  const shifts = await prisma.shift.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  const departments = [...new Set(loaded.map((e) => e.department).filter((d): d is string => !!d))].sort();
  const bulkMsg = bulk === "active" ? t("bulk.doneActive", { n: Number(bulkN) || 0 })
    : bulk === "inactive" ? t("bulk.doneInactive", { n: Number(bulkN) || 0 })
    : bulk === "department" ? t("bulk.doneDept", { n: Number(bulkN) || 0, d: bulkV ?? "" })
    : bulk === "shift" ? t("bulk.doneShift", { n: Number(bulkN) || 0, s: bulkV ?? "" })
    : null;
  const missing = employees.filter((e) => e.pfApplicable && !e.uan).length;
  const genCount = generated !== undefined ? Number(generated) : null;
  const skipCount = skipped !== undefined ? Number(skipped) : 0;
  const loansAdded = Number(loans) || 0;
  const loansClosed = Number(closed) || 0;
  const eligCount = eligible !== undefined ? Number(eligible) : 0;

  return (
    <>
      <div className="ph-head">
        <div>
          <h1>{t("nav.employees")}</h1>
          <div className="sub">{isHr ? t("emps.subHr") : t("emps.subAll")} · {t("emps.activeCount", { n: active })}</div>
        </div>
        <span className="sp" />
        <a className="btn" href="/api/employees/template">{t("emps.template")}</a>
        <Link className="btn" href="/employees/import">{t("emps.import")}</Link>
        <a className="btn" href="/api/employees/export">{t("emps.export")}</a>
        <form action={fillMissingNamesAction}><Submit className="btn">{t("emps.fillNames")}</Submit></form>
        {isHr ? (
          <>
            <Link className="btn" href="/employees/new">{t("emp.add")}</Link>
            <form action={generateEmployeesAction}><Submit className="btn p">{t("emps.generate")}</Submit></form>
          </>
        ) : (
          <Link className="btn p" href="/employees/new">{t("emp.add")}</Link>
        )}
      </div>
      {bulkMsg && <FlashToast msg={bulkMsg} drop={["bulk", "n", "v"]} />}
      {removed !== undefined && Number(removed) > 0 && <div className="notice" role="status" style={{ marginBottom: 14 }}>{t("emps.deletedMany", { n: Number(removed) })}</div>}
      {kept && <div className="notice err" role="alert" style={{ marginBottom: 14 }}>{t("emps.keptMany", { list: kept })}</div>}
      {deleted && <div className="notice" role="status" style={{ marginBottom: 14 }}>{t("emps.deleted", { name: deleted, code: code ?? "" })}</div>}
      {named !== undefined && !isNaN(Number(named)) && <div className="notice" style={{ marginBottom: 14 }}>{t("emps.namesFilled", { n: Number(named) })}</div>}
      {isHr && genCount !== null && !isNaN(genCount) && (
        <div className={`notice ${genCount > 0 || loansAdded > 0 || loansClosed > 0 ? "" : "warn"}`} style={{ marginBottom: 14 }}>
          {eligCount === 0
            ? t("emps.noneEligible")
            : genCount > 0
              ? `${t("emps.generated", { n: genCount })}${skipCount ? ` ${t("emps.keptSome", { n: skipCount })}` : ""}`
              : t("emps.allThere", { n: eligCount })}
          {loansAdded > 0 && ` ${t("emps.loansAdded", { n: loansAdded })}`}
          {loansClosed > 0 && ` ${t("emps.loansClosed", { n: loansClosed })}`}
        </div>
      )}
      {isHr && genCount !== null && check && <div className="notice warn">{t("emps.loansCheck", { codes: check })} <Link className="row-link" href="/loans">{t("nav.loans")}</Link></div>}
      <section className="panel">
        <div className="panel-h">
          <div className="seg">
            <Link className={show === "active" ? "on" : ""} href="?show=active">{t("emps.active")} {active}</Link>
            <Link className={show === "left" ? "on" : ""} href="?show=left">{t("emps.left")} {left}</Link>
            <Link className={show === "all" ? "on" : ""} href="?show=all">{t("emps.all")}</Link>
          </div>
          <span className="sp" style={{ flex: 1 }} />
          {missing > 0 && <span className="chip o">{t("emps.missingUan", { n: missing })}</span>}
        </div>
        {employees.length === 0 ? (
          <div className="empty">
            <b>{isHr ? t("emps.noneHr") : t("emps.none")}</b>
            {isHr ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, marginTop: 6 }}>
                <span>{t("emps.generateHint")}</span>
                <form action={generateEmployeesAction}><Submit className="btn p">{t("emps.generate")}</Submit></form>
              </div>
            ) : (
              t("emps.addOrImport")
            )}
          </div>
        ) : (
          <>
          <BulkDeleteBar hr={isHr} shifts={shifts} departments={departments} />
          <ListView id="employees" rows={list} initial={{ q: q || undefined, dept, page: Number(page) || undefined, per: Number(per) || undefined }}>
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th className="pick-cell"><SelectAll /></th><th>{t("emps.code")}</th><th>{t("emps.name")}</th><th>{t("emp.department")}</th><th>{t("profile.designation")}</th><th>UAN</th><th>ESI IP</th><th className="r">{t("emps.grossMonth")}</th><th>PF/ESI</th><th className="r"><span className="sr-only">{t("emp.delete")}</span></th></tr></thead>
            <tbody>
              {employees.map((e) => {
                const s = e.salaries[0];
                const gross = s ? s.basic + s.da + s.hra + s.conveyance + s.otherAllowance : 0;
                return (
                  <tr key={e.id} data-row={e.id}>
                    <td className="pick-cell"><input type="checkbox" className="pick" name="ids" value={e.id} form="bulk-del" aria-label={t("emps.selectRow", { name: e.name })} /></td>
                    <td><span className="code">{e.empCode}</span></td>
                    <td><Link className="row-link" href={`/employees/${e.id}`}>{e.name}</Link>{!e.active && <span className="chip g" style={{ marginLeft: 8 }}>{t("emps.left")}</span>}</td>
                    <td>{e.department ?? "—"}</td><td>{e.designation ?? "—"}</td>
                    <td className="t">{e.uan ?? (!e.pfEsiCovered ? "—" : <span className="chip o">{t("emps.missing")}</span>)}</td>
                    <td className="t">{e.esiIp ?? "—"}</td>
                    <td className="t r">{gross ? "₹" + gross.toLocaleString("en-IN") : <span className="chip y">{t("emps.noSalary")}</span>}</td>
                    <td>{e.pfEsiCovered ? <span className="chip">{t("emps.covered")}</span> : <span className="chip g">{t("emps.notCovered")}</span>}</td>
                    <td className="r del-cell"><DeleteEmployee employeeId={e.id} name={e.name} code={e.empCode} hr={isHr} compact /></td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
          </ListView>
          </>
        )}
      </section>
    </>
  );
}
