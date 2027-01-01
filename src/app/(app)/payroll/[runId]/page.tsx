import { RowFinder } from "./RowFinder";
import { Submit } from "@/components/Submit";
import { SlipsBar } from "./SlipsBar";
import { SelectAll } from "@/components/bulk/SelectAll";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { payslipsForUser, latestUnlock, laterClosedMonths, ym } from "@/lib/payroll/run";
import { emiDue } from "@/lib/loans";
import { payslipsForHrRun } from "@/lib/hr/payroll";
import { LANGS, LANG_SHORT, LANG_NAMES } from "@/i18n/langs";
import { inr } from "@/lib/format";
import { recalc, finalize, reopen, lock, unlock, otherDeduction, skipEmi } from "../actions";
import { getT } from "@/i18n/server";
import { monthIn, dateIn } from "@/i18n";
import { loadTermsFor, personIn } from "@/lib/names/display";

const STATUS_CHIP: Record<string, string> = { DRAFT: "chip y", FINAL: "chip", LOCKED: "chip dk" };

export default async function RunPage({ params, searchParams }: { params: Promise<{ runId: string }>; searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser();
  const { lang, t } = await getT();
  const { runId } = await params;
  const { error } = await searchParams;
  const isHr = user.role === "HR";
  const run = isHr
    ? await prisma.hrPayrollRun.findUnique({ where: { id: Number(runId) } })
    : await prisma.payrollRun.findUnique({ where: { id: Number(runId) } });
  if (!run) notFound();
  const terms = await loadTermsFor(lang);
  const slips = (isHr
    ? (await payslipsForHrRun(run.id)).map((p) => ({ ...p, employeeId: p.hrEmployeeId, employee: p.hrEmployee }))
    : await payslipsForUser(user, run.id)
  ).map((p) => ({ ...p, employee: personIn(lang, p.employee, terms) }));
  const monthEnd = new Date(run.year, run.month, 0, 23, 59, 59);
  const named = { id: true, name: true, empCode: true, nameHi: true, namePa: true } as const;
  const noSalary = (isHr
    ? await prisma.hrEmployee.findMany({ where: { active: true, salaries: { none: { effectiveFrom: { lte: monthEnd } } } }, select: named })
    : await prisma.employee.findMany({ where: { ...employeeScope(user), active: true, salaries: { none: { effectiveFrom: { lte: monthEnd } } } }, select: named })
  ).map((e) => personIn(lang, e, terms));
  const missed = slips.filter((p) => p.warnings.includes("MISSED_PUNCH"));
  const negative = slips.filter((p) => p.warnings.includes("NEGATIVE_NET"));
  const capped = slips.filter((p) => p.warnings.includes("LOAN_CAPPED"));
  const sum = (k: keyof (typeof slips)[number]) => slips.reduce((a, p) => a + (p[k] as number), 0);
  const draft = run.status === "DRAFT";
  const c = STATUS_CHIP[run.status];
  const l = t(`pay.${run.status as "DRAFT" | "FINAL" | "LOCKED"}`);
  const hidden = <input type="hidden" name="runId" value={run.id} />;
  const key = ym(run.year, run.month);
  // Loans with an EMI due (or skipped) this month, per employee, for the Skip EMI control on a draft.
  const empIds = slips.map((p) => p.employeeId);
  const monthLoans = !draft ? [] : isHr
    ? (await prisma.hrLoan.findMany({ where: { hrEmployeeId: { in: empIds }, status: "OPEN" }, include: { skips: { where: { month: key } } }, orderBy: { id: "asc" } })).map((l) => ({ ...l, employeeId: l.hrEmployeeId }))
    : await prisma.loan.findMany({ where: { employeeId: { in: empIds }, status: "OPEN" }, include: { skips: { where: { month: key } } }, orderBy: { id: "asc" } });
  const loansByEmp = new Map<number, typeof monthLoans>();
  for (const ln of monthLoans) {
    if (emiDue(ln, key) === 0 && ln.skips.length === 0) continue;
    loansByEmp.set(ln.employeeId, [...(loansByEmp.get(ln.employeeId) ?? []), ln]);
  }
  const side = isHr ? "HR" : "ADMIN";
  const unlocked = await latestUnlock(run.id, side);
  const later = run.status === "LOCKED" ? await laterClosedMonths(run.year, run.month, side) : [];
  const stage = draft ? 2 : run.status === "FINAL" ? 3 : 5;
  const stages = [t("run.stageRun"), t("run.stageCheck"), t("run.stageFinalize"), t("run.stageSlips"), t("run.stageLock")];
  return (
    <>
      <div className="ph-head">
        <div><h1>{monthIn(lang, run.year, run.month)}</h1><div className="sub"><Link href="/payroll">{t("nav.payroll")}</Link> · <span className={c}>{l}</span> · {t("run.employeesN", { n: slips.length })}</div></div>
        <span className="sp" />
        {draft && <form action={recalc}>{hidden}<Submit className="btn">{t("run.recalc")}</Submit></form>}
        {draft && <form action={finalize}>{hidden}<Submit className="btn p" disabled={slips.length === 0}>{t("run.finalize")}</Submit></form>}
        {run.status === "FINAL" && <form action={reopen}>{hidden}<Submit className="btn">{t("run.reopen")}</Submit></form>}
        {run.status === "FINAL" && <form action={lock}>{hidden}<Submit className="btn dark" title={t("run.lockTitle")}>{t("run.lock")}</Submit></form>}
      </div>
      <section className="temper" aria-label={t("run.progress")}>
        <div><h2>{t("run.monthEnd")}</h2><p>{draft ? t("run.hintDraft") : run.status === "FINAL" ? t("run.hintFinal") : t("run.hintLocked")}</p></div>
        <div>
          <div className="stages" style={{ gridTemplateColumns: "repeat(5, 1fr)" }}>{stages.map((s, i) => <div key={s} className={`stg ${i < stage - 1 ? "done" : i === stage - 1 && run.status !== "LOCKED" ? "hot" : run.status === "LOCKED" ? "done" : ""}`} />)}</div>
          <div className="lbl" style={{ gridTemplateColumns: "repeat(5, 1fr)" }}>{stages.map((s, i) => <span key={s} className={i === stage - 1 && run.status !== "LOCKED" ? "hot" : ""}><b>{s}</b></span>)}</div>
        </div>
      </section>
      {error && <div className="notice err">{error}</div>}
      {unlocked && <div className="muted" style={{ fontSize: 12.5, margin: "-4px 0 12px" }}>{t("run.unlockedBy", { by: unlocked.by, at: dateIn(lang, unlocked.at), reason: unlocked.reason })}</div>}
      {run.status === "LOCKED" && (
        <section className="panel"><div className="panel-b" style={{ paddingTop: 14 }}>
          <details>
            <summary className="muted" style={{ fontSize: 13, cursor: "pointer" }}>{t("run.unlockSummary")}</summary>
            <form action={unlock} style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12, maxWidth: 560 }}>{hidden}
              <div className="field"><label htmlFor="reason">{t("run.why")}</label>
                <input className="input" id="reason" name="reason" required minLength={5} placeholder={t("run.whyExample")} /></div>
              {later.length > 0 && <div className="notice">{t("run.laterFinal", { months: later.join(", ") })}</div>}
              <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>{t("run.unlockNote")}</p>
              <div><Submit className="btn dark">{t("run.unlockButton")}</Submit></div>
            </form>
          </details>
        </div></section>
      )}
      {draft && missed.length > 0 && <div className="notice warn">{t("run.missedWarn", { n: missed.length })} <Link href="/attendance/exceptions">{t("att.exceptions")}</Link>{t("run.missedWarn2")}</div>}
      {noSalary.length > 0 && <div className="notice warn">{t("run.noSalary")} {noSalary.map((e, i) => <span key={e.id}>{i ? ", " : ""}<Link href={`/employees/${e.id}?tab=salary`}>{e.name}</Link></span>)}.</div>}
      {negative.length > 0 && <div className="notice err">{t("run.negative", { names: negative.map((p) => p.employee.name).join(", ") })}</div>}
      {capped.length > 0 && <div className="notice warn">{t("run.capped", { names: capped.map((p) => p.employee.name).join(", ") })}</div>}
      {!draft && (
        <section className="panel"><div className="panel-h"><h2>{t("run.downloads")}</h2><span className="m">{t("run.downloadsNote")}</span>
          <div className="r">
            <a className="btn sm" href={`/api/payroll/${run.id}/wages.xlsx`}>{t("run.form1")} · Excel</a>
            <a className="btn sm" href={`/api/payroll/${run.id}/wages.pdf`}>{t("run.form1")} · PDF</a>
            <a className="btn sm" href={`/api/payroll/${run.id}/sheet.xlsx`}>{t("run.sheetExcel")}</a>
            <a className="btn sm" href={`/api/payroll/${run.id}/slips.pdf`}>{t("run.allSlips")}</a>
          </div></div></section>
      )}
      <section className="panel">
        <div className="panel-h"><h2>{t("run.salarySheet")}</h2><span className="m">{draft ? t("run.editableNote") : t("run.readOnly")}</span></div>
        {slips.length === 0 ? <div className="empty"><b>{t("run.noPayslips")}</b>{t("run.addSalaries")}</div> : (
          <>
          <div className="run-find"><RowFinder people={slips.map((p) => ({ id: p.employeeId, code: p.employee.empCode, name: p.employee.name }))} /></div>
          {!draft && <SlipsBar runId={run.id} />}
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr>{!draft && <th className="pick-cell"><SelectAll form="bulk-slips" /></th>}<th>{t("emps.code")}</th><th>{t("att.employee")}</th><th className="r">{t("slip.paidDaysLabel")}</th><th className="r">{t("slip.gross")}</th><th className="r">OT</th><th className="r">PF</th><th className="r">ESI</th><th className="r">LWF</th><th className="r">{t("run.loan")}</th><th className="r">{t("slip.advance")}</th><th className="r">{t("slip.other")}</th><th className="r">{t("slip.netPay")}</th><th></th></tr></thead>
            <tbody>{slips.map((p) => (
              <tr key={p.id} id={`slip-${p.employeeId}`}>
                {!draft && <td className="pick-cell"><input type="checkbox" className="pick" name="ids" value={p.employeeId} form="bulk-slips" aria-label={t("emps.selectRow", { name: p.employee.name })} /></td>}
                <td><span className="code">{p.employee.empCode}</span></td>
                <td>{p.employee.name}{p.warnings.includes("MISSED_PUNCH") && <span className="chip o" style={{ marginLeft: 6 }}>{t("common.status.MP")}</span>}</td>
                <td className="t r">{p.paidDays} / {p.daysInMonth}</td><td className="t r">{inr(p.gross)}</td><td className="t r">{p.otPay ? inr(p.otPay) : "—"}</td>
                <td className="t r">{inr(p.pfEmployee)}</td><td className="t r">{p.esiEmployee ? inr(p.esiEmployee) : "—"}</td><td className="t r">{inr(p.lwfEmployee)}</td>
                <td className="t r">{p.loanDeduction ? inr(p.loanDeduction) : "—"}</td><td className="t r">{p.advanceDeduction ? inr(p.advanceDeduction) : "—"}</td>
                <td className="t r">{draft ? (
                  <form action={otherDeduction} style={{ display: "inline-flex", gap: 4 }}>{hidden}<input type="hidden" name="employeeId" value={p.employeeId} />
                    <input className="input sm" name="amount" type="number" min={0} defaultValue={p.otherDeduction} style={{ width: 80, textAlign: "right" }} aria-label={t("run.otherDedFor", { name: p.employee.name })} /><Submit className="btn sm">{t("run.set")}</Submit></form>
                ) : p.otherDeduction ? inr(p.otherDeduction) : "—"}</td>
                <td className="t r"><b>{inr(p.netPay)}</b></td>
                <td>{!draft && <span className="slip-links"><a className="btn sm" href={`/api/payroll/${run.id}/slip-${p.employeeId}.pdf`}>{t("run.slip")}</a>{LANGS.map((l) => <a key={l} className="slip-lang" href={`/api/payroll/${run.id}/slip-${p.employeeId}.pdf?lang=${l}`} title={LANG_NAMES[l]} lang={l}>{LANG_SHORT[l]}</a>)}</span>}
                  {draft && loansByEmp.has(p.employeeId) && (
                    <details style={{ position: "relative" }}>
                      <summary className="btn sm" style={{ listStyle: "none" }}>{t("run.skipEmi")}</summary>
                      <div style={{ position: "absolute", right: 0, top: "calc(100% + 6px)", zIndex: 5, display: "flex", flexDirection: "column", gap: 8, padding: 12, background: "#141b17", border: "1px solid #ffffff1f", borderRadius: 12, boxShadow: "0 12px 32px #0008" }}>
                        {loansByEmp.get(p.employeeId)!.map((ln) => {
                          const skipped = ln.skips.length > 0;
                          return (
                            <form key={ln.id} action={skipEmi} style={{ display: "flex", gap: 8, alignItems: "center", whiteSpace: "nowrap" }}>{hidden}
                              <input type="hidden" name="loanId" value={ln.id} /><input type="hidden" name="month" value={key} /><input type="hidden" name="skip" value={skipped ? "0" : "1"} />
                              <span className="muted" style={{ fontSize: 12 }}>{t("run.emiLine", { type: ln.type === "LOAN" ? t("emp.loan") : t("emp.advance"), amount: inr(ln.emi) })}{skipped && ` · ${t("run.skipped")}`}</span>
                              <Submit className="btn sm">{skipped ? t("run.undoSkip") : t("run.skipThisMonth")}</Submit>
                            </form>
                          );
                        })}
                      </div>
                    </details>
                  )}
                </td>
              </tr>
            ))}</tbody>
            <tfoot><tr>{!draft && <td></td>}<td></td><td>{t("run.total")}</td><td></td><td className="t r">{inr(sum("gross"))}</td><td className="t r">{inr(sum("otPay"))}</td><td className="t r">{inr(sum("pfEmployee"))}</td><td className="t r">{inr(sum("esiEmployee"))}</td><td className="t r">{inr(sum("lwfEmployee"))}</td><td className="t r">{inr(sum("loanDeduction"))}</td><td className="t r">{inr(sum("advanceDeduction"))}</td><td className="t r">{inr(sum("otherDeduction"))}</td><td className="t r">{inr(sum("netPay"))}</td><td></td></tr></tfoot>
          </table></div>
          </>
        )}
      </section>
      <section className="panel">
        <div className="panel-h"><h2>{t("run.employer")}</h2></div>
        <div className="panel-b" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 18 }}>
          <div><div className="muted">EPF (3.67%)</div><div className="big n" style={{ fontSize: 24 }}>{inr(sum("pfEmployerEpf"))}</div></div>
          <div><div className="muted">EPS (8.33%)</div><div className="big n" style={{ fontSize: 24 }}>{inr(sum("eps"))}</div></div>
          <div><div className="muted">ESI (3.25%)</div><div className="big n" style={{ fontSize: 24 }}>{inr(sum("esiEmployer"))}</div></div>
          <div><div className="muted">{t("run.lwfEmployer")}</div><div className="big n" style={{ fontSize: 24 }}>{inr(sum("lwfEmployer"))}</div></div>
        </div>
      </section>
    </>
  );
}
