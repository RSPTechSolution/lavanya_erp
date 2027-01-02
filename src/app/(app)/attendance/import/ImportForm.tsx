"use client";
import { DateField } from "@/components/DateField";
import Link from "@/components/Link";
import { BusyButton } from "@/components/Submit";
import { useActionState, useState } from "react";
import { importAttendance, importHrPdfAttendance } from "./actions";
import { useT } from "@/i18n/client";
import { monthIn } from "@/i18n";

export default function ImportForm({ month: initial, hr = false }: { month: string; hr?: boolean }) {
  const [month, setMonth] = useState(initial);
  const [pdf, pdfAction, pdfPending] = useActionState(importHrPdfAttendance, undefined);
  const [s, action, pending] = useActionState(importAttendance, undefined);
  const { t, lang } = useT();
  const nice = s?.month ? monthIn(lang, Number(s.month.slice(0, 4)), Number(s.month.slice(5, 7))) : "";
  const pdfNice = pdf?.month ? monthIn(lang, Number(pdf.month.slice(0, 4)), Number(pdf.month.slice(5, 7))) : "";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 820 }}>
      {/* The muster roll PDF import stays with the admin; HR imports the in/out sheet below. */}
      {!hr && <section className="panel">
        <div className="panel-h">
          <h2>{t("att.pdfTitle")}</h2>
          <span className="chip">{t("att.pdfScope")}</span>
        </div>
        <div className="panel-b" style={{ paddingTop: 16, display: "flex", flexDirection: "column", gap: 16 }}>
          <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>{t("att.pdfHint")}</p>
          <form action={pdfAction} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="field">
              <label htmlFor="pdf-file">{t("att.pdfFile")}</label>
              <input className="input" style={{ paddingTop: 7 }} id="pdf-file" name="file" type="file" accept=".pdf,application/pdf" required />
            </div>
            <div>
              <button className="btn p" disabled={pdfPending} aria-busy={pdfPending}>
                {pdfPending ? t("att.pdfImporting") : t("att.pdfBtn")}
              </button>
            </div>
            {pdf?.month && (
              <div className="notice" role="status">
                {pdf.people
                  ? t("att.pdfImported", { month: pdfNice, days: pdf.days ?? 0, people: pdf.people })
                  : t("att.pdfNone", { month: pdfNice })}
              </div>
            )}
            {pdf?.skipped && pdf.skipped.length > 0 && (
              <div className="notice warn" role="status">
                {t("att.pdfSkipped", { count: pdf.skipped.length, list: pdf.skipped.map((x) => `${x.empCode} (${x.name})`).join(", ") })}
              </div>
            )}
            {pdf?.errors && (
              <div role="alert">
                <div className="notice err" style={{ marginBottom: 10 }}>{t("imp.nothingImported")}</div>
                <table className="tbl">
                  <thead><tr><th>{t("imp.row")}</th><th>{t("imp.problem")}</th></tr></thead>
                  <tbody>{pdf.errors.map((e, i) => <tr key={i}><td className="t">{e.row || "—"}</td><td style={{ whiteSpace: "normal" }}>{e.message}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </form>
        </div>
      </section>}

      <section className="panel">
        <div className="panel-h">
          <h2>{t(hr ? "att.hrExcelTitle" : "att.adminExcelTitle")}</h2>
          <span className="chip g">{t(hr ? "att.hrScope" : "att.adminScope")}</span>
        </div>
        <div className="panel-b" style={{ paddingTop: 16, display: "flex", flexDirection: "column", gap: 20 }}>
          <div>
            <h3 style={{ margin: "0 0 4px" }}>{t("att.getSheet")}</h3>
            <p className="muted" style={{ margin: "0 0 12px" }}>{t("att.getSheetHint")}</p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
              <div className="field"><label htmlFor="month">{t("pay.month")}</label><DateField kind="month" id="month" value={month} onChange={setMonth} /></div>
              {month && <a className="btn" href={`/api/attendance/sheet?month=${month}`}>{t("att.download")}</a>}
              {month && <a className="btn" href={`/api/attendance/sheet?month=${month}&sample=1`}>{t("att.downloadSample")}</a>}
            </div>
          </div>
          <div>
            <h3 style={{ margin: "0 0 4px" }}>{t("att.fillSheet")}</h3>
            <p className="muted" style={{ margin: 0, maxWidth: "65ch", lineHeight: 1.6 }}>{t("att.fillSheetHint")}</p>
          </div>
          <form action={action} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <h3 style={{ margin: 0 }}>{t("att.sendSheet")}</h3>
            <div className="field"><label htmlFor="file">{t("imp.file")}</label><input className="input" style={{ paddingTop: 7 }} id="file" name="file" type="file" accept=".xlsx" required /></div>
            <div><BusyButton className="btn" pending={pending}>{pending ? t("imp.importing") : t("att.import")}</BusyButton></div>
            {s?.month && <div className="notice" role="status">{s.days ? t("att.imported", { month: nice, days: s.days, people: s.people ?? 0 }) : t("att.importedNone", { month: nice })} <Link href={`/attendance/monthly?month=${s.month}`}>{t("att.seeMonth")}</Link></div>}
            {s?.errors && (
              <div role="alert">
                <div className="notice err" style={{ marginBottom: 10 }}>{t("imp.nothingImported")}</div>
                <table className="tbl"><thead><tr><th>{t("imp.row")}</th><th>{t("imp.problem")}</th></tr></thead>
                  <tbody>{s.errors.map((e, i) => <tr key={i}><td className="t">{e.row || "—"}</td><td style={{ whiteSpace: "normal" }}>{e.message}</td></tr>)}</tbody></table>
              </div>
            )}
          </form>
        </div>
      </section>
    </div>
  );
}
