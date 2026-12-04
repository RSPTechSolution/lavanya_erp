"use client";
import { keepValues } from "@/components/keepForm";
import { useActionState } from "react";
import { saveSalaryStructure } from "./actions";

export function SalaryForm({ employeeId, current }: { employeeId: number; current?: Record<string, number> }) {
  const [s, action, pending] = useActionState(saveSalaryStructure, undefined);
  const firstOfMonth = new Date().toISOString().slice(0, 8) + "01";
  const f = (name: string, label: string) => (
    <div className="field">
      <label htmlFor={`s-${name}`}>{label}</label>
      <input className="input" id={`s-${name}`} name={name} type="number" min={0} step="1" defaultValue={current?.[name] ?? 0} />
    </div>
  );
  return (
    <form onSubmit={keepValues(action)} className="panel-b" style={{ paddingTop: 12 }}>
      <input type="hidden" name="employeeId" value={employeeId} />
      {s?.error && <div className="notice err" style={{ marginBottom: 12 }}>{s.error}</div>}
      {s?.ok && <div className="notice" style={{ marginBottom: 12 }}>{s.ok}</div>}
      <div className="form-grid">
        <div className="field"><label htmlFor="s-eff">Applies from</label><input className="input" id="s-eff" name="effectiveFrom" type="date" defaultValue={firstOfMonth} required /></div>
        {f("basic", "Basic (₹ / month)")}
        {f("da", "DA (₹ / month)")}
        {f("hra", "HRA (₹ / month)")}
        {f("conveyance", "Conveyance (₹ / month)")}
        {f("otherAllowance", "Other allowance (₹ / month)")}
        {f("otRatePerHour", "Overtime rate (₹ / hour)")}
      </div>
      <div style={{ marginTop: 16 }}><button className="btn p" disabled={pending}>{pending ? "Saving…" : "Save new salary"}</button></div>
    </form>
  );
}
