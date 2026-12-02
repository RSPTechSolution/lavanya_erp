"use client";
import Link from "next/link";
import { useActionState } from "react";
import { importEmployees } from "./actions";

export default function ImportPage() {
  const [s, action, pending] = useActionState(importEmployees, undefined);
  return (
    <>
      <div className="ph-head"><div><h1>Import employees</h1><div className="sub"><Link href="/employees">Employees</Link> · from Excel</div></div></div>
      <div className="grid-main">
        <section className="panel">
          <form action={action} className="panel-b" style={{ paddingTop: 18, display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="field"><label htmlFor="file">Excel file (.xlsx)</label><input className="input" style={{ paddingTop: 7 }} id="file" name="file" type="file" accept=".xlsx" required /></div>
            <div><button className="btn p" disabled={pending}>{pending ? "Checking and importing…" : "Import"}</button></div>
            {s?.ok && <div className="notice">{s.ok} <Link href="/employees">See employees</Link></div>}
            {s?.errors && s.errors.length > 0 && (
              <div>
                <div className="notice err" style={{ marginBottom: 10 }}>Nothing was imported. Fix these rows in the file and upload it again.</div>
                <table className="tbl"><thead><tr><th>Row</th><th>Problem</th></tr></thead>
                  <tbody>{s.errors.map((e, i) => <tr key={i}><td className="t">{e.row || "—"}</td><td style={{ whiteSpace: "normal" }}>{e.message}</td></tr>)}</tbody></table>
              </div>
            )}
          </form>
        </section>
        <section className="panel">
          <div className="panel-h"><h3>How it works</h3></div>
          <div className="panel-b" style={{ color: "var(--s5)", lineHeight: 1.6 }}>
            <p style={{ marginTop: 0 }}>1. <a href="/api/employees/template">Download the template</a> (or export your current list) and fill one row per employee.</p>
            <p>2. A row whose EmpCode already exists updates that employee; a new EmpCode adds one.</p>
            <p>3. Every row is checked first. If any row has a problem, nothing is imported.</p>
            <p style={{ marginBottom: 0 }}>4. Use Y / N for the PF and ESI columns. Salary columns are monthly rupees without commas.</p>
          </div>
        </section>
      </div>
    </>
  );
}
