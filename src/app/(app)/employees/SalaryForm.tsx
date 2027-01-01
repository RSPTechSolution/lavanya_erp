"use client";
import { DateField } from "@/components/DateField";
import { keepValues } from "@/components/keepForm";
import { BusyButton } from "@/components/Submit";
import { useActionState } from "react";
import { saveSalaryStructure } from "./actions";
import { useT } from "@/i18n/client";

export function SalaryForm({ employeeId, current }: { employeeId: number; current?: Record<string, number> }) {
  const [s, action, pending] = useActionState(saveSalaryStructure, undefined);
  const { t } = useT();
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
        <div className="field"><label htmlFor="s-eff">{t("sal.appliesFrom")}</label><DateField id="s-eff" name="effectiveFrom" defaultValue={firstOfMonth} required /></div>
        {f("basic", t("sal.basic"))}
        {f("da", t("sal.da"))}
        {f("hra", t("sal.hra"))}
        {f("conveyance", t("sal.conveyance"))}
        {f("otherAllowance", t("sal.otherAllowance"))}
        {f("otRatePerHour", t("sal.otRate"))}
      </div>
      <div style={{ marginTop: 16 }}><BusyButton className="btn p" pending={pending}>{pending ? t("common.saving") : t("sal.save")}</BusyButton></div>
    </form>
  );
}
