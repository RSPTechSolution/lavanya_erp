"use client";
import Link from "@/components/Link";
import { BusyButton } from "@/components/Submit";
import { useActionState } from "react";
import { importEmployees } from "./actions";
import { useT } from "@/i18n/client";

// Sheet names stay English in every language: the import finds the sheets by these names.
const EMPLOYEES_SHEET = "Employees";
const ATTENDANCE_SHEET = "Attendance";

export default function ImportPage() {
  const [s, action, pending] = useActionState(importEmployees, undefined);
  const { t } = useT();
  return (
    <>
      <div className="ph-head"><div><h1>{t("imp.title")}</h1><div className="sub"><Link href="/employees">{t("nav.employees")}</Link> · {t("imp.fromExcel")}</div></div></div>
      <div className="grid-main">
        <section className="panel">
          <form action={action} className="panel-b" style={{ paddingTop: 18, display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="field"><label htmlFor="file">{t("imp.file")}</label><input className="input" style={{ paddingTop: 7 }} id="file" name="file" type="file" accept=".xlsx" required /></div>
            <div><BusyButton className="btn p" pending={pending}>{pending ? t("imp.importing") : t("imp.import")}</BusyButton></div>
            {s?.ok && <div className="notice">{s.ok} <Link href="/employees">{t("imp.seeEmployees")}</Link></div>}
            {s?.errors && s.errors.length > 0 && (() => {
              const saved = s.errors.find((e) => !e.sheet && e.message.startsWith("Employees were saved"));
              const rows = s.errors.filter((e) => e !== saved);
              return (
                <div>
                  <div className="notice err" style={{ marginBottom: 10 }}>{saved ? saved.message : t("imp.nothingImported")}</div>
                  <table className="tbl"><thead><tr><th>{t("imp.sheet")}</th><th>{t("imp.row")}</th><th>{t("imp.problem")}</th></tr></thead>
                    <tbody>{rows.map((e, i) => <tr key={i}><td>{e.sheet ?? "—"}</td><td className="t">{e.row || "—"}</td><td style={{ whiteSpace: "normal" }}>{e.message}</td></tr>)}</tbody></table>
                </div>
              );
            })()}
          </form>
        </section>
        <section className="panel">
          <div className="panel-h"><h3>{t("imp.how")}</h3></div>
          <div className="panel-b" style={{ color: "var(--s5)", lineHeight: 1.6 }}>
            <p style={{ marginTop: 0 }}>1. <a href="/api/employees/template">{t("imp.downloadTemplate")}</a> {t("imp.step1")}</p>
            <p>2. <b>{EMPLOYEES_SHEET}</b> {t("imp.step2")}</p>
            <p>3. <b>{ATTENDANCE_SHEET}</b> {t("imp.step3")}</p>
            <p>4. {t("imp.step4")}</p>
            <p style={{ marginBottom: 0 }}>5. {t("imp.step5")}</p>
          </div>
        </section>
      </div>
    </>
  );
}
