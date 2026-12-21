"use client";
import Link from "@/components/Link";
import { useActionState, useState } from "react";
import { importAttendance } from "./actions";
import { useT } from "@/i18n/client";
import { monthIn } from "@/i18n";

export default function ImportForm({ month: initial }: { month: string }) {
  const [month, setMonth] = useState(initial);
  const [s, action, pending] = useActionState(importAttendance, undefined);
  const { t, lang } = useT();
  const nice = s?.month ? monthIn(lang, Number(s.month.slice(0, 4)), Number(s.month.slice(5, 7))) : "";
  return (
    <section className="panel" style={{ maxWidth: 820 }}>
      <div className="panel-b" style={{ paddingTop: 20, display: "flex", flexDirection: "column", gap: 24 }}>
        <div>
          <h3 style={{ margin: "0 0 4px" }}>{t("att.getSheet")}</h3>
          <p className="muted" style={{ margin: "0 0 12px" }}>{t("att.getSheetHint")}</p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
            <div className="field"><label htmlFor="month">{t("pay.month")}</label><input className="input" id="month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></div>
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
          <div><button className="btn p" disabled={pending} aria-busy={pending}>{pending ? t("imp.importing") : t("att.import")}</button></div>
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
  );
}
