"use client";
import Link from "next/link";
import { useActionState } from "react";
import { importEmployees } from "./actions";

export default function ImportPage() {
  const [s, action, pending] = useActionState(importEmployees, undefined);
  return (
    <>
      <div className="ph-head"><div><h1>Import employees and attendance</h1><div className="sub"><Link href="/employees">Employees</Link> · from Excel</div></div></div>
      <div className="grid-main">
        <section className="panel">
          <form action={action} className="panel-b" style={{ paddingTop: 18, display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="field"><label htmlFor="file">Excel file (.xlsx)</label><input className="input" style={{ paddingTop: 7 }} id="file" name="file" type="file" accept=".xlsx" required /></div>
            <div><button className="btn p" disabled={pending}>{pending ? "Checking and importing…" : "Import"}</button></div>
            {s?.ok && <div className="notice">{s.ok} <Link href="/employees">See employees</Link></div>}
            {s?.errors && s.errors.length > 0 && (() => {
              const saved = s.errors.find((e) => !e.sheet && e.message.startsWith("Employees were saved"));
              const rows = s.errors.filter((e) => e !== saved);
              return (
                <div>
                  <div className="notice err" style={{ marginBottom: 10 }}>{saved ? saved.message : "Nothing was imported. Fix these rows in the file and upload it again."}</div>
                  <table className="tbl"><thead><tr><th>Sheet</th><th>Row</th><th>Problem</th></tr></thead>
                    <tbody>{rows.map((e, i) => <tr key={i}><td>{e.sheet ?? "—"}</td><td className="t">{e.row || "—"}</td><td style={{ whiteSpace: "normal" }}>{e.message}</td></tr>)}</tbody></table>
                </div>
              );
            })()}
          </form>
        </section>
        <section className="panel">
          <div className="panel-h"><h3>How it works</h3></div>
          <div className="panel-b" style={{ color: "var(--s5)", lineHeight: 1.6 }}>
            <p style={{ marginTop: 0 }}>1. <a href="/api/employees/template">Download the template</a> (or export your current list). Both sheets have an EXAMPLE row showing what to type; leave it or type over it, it is never imported. Hover a column heading in Excel to see what goes in it.</p>
            <p>2. <b>Employees</b> sheet: one row per employee. A row whose EmpCode already exists updates that employee; a new EmpCode adds one. <b>eSSL ID</b> is the person&apos;s user ID on the attendance machine.</p>
            <p>3. <b>Attendance</b> sheet: one line per person per day, with Date like 05-12-2026 and In / Out like 09:00. The app works out Present, Half day and OT from the person&apos;s shift, just as for times typed on the Attendance page.</p>
            <p>4. Every row is checked first. If any row has a problem, nothing on that sheet is imported and the table shows the sheet and row.</p>
            <p style={{ marginBottom: 0 }}>5. Use Y / N for the PF and ESI columns. Salary columns are monthly rupees without commas; Salary From is the month they start, like 2026-12.</p>
          </div>
        </section>
      </div>
    </>
  );
}
