"use client";
import { useActionState } from "react";
import { adjustLeaveAction } from "../actions";
import { Submit } from "@/components/Submit";
import { useT } from "@/i18n/client";

/** Add or take away leave days for this employee, with a reason. */
export function AdjustLeave({ employeeId, year, types, side }: { employeeId: number; year: number; types: { id: number; code: string; name: string }[]; side: string }) {
  const { t } = useT();
  const [s, action] = useActionState(adjustLeaveAction, undefined);
  return (
    <form action={action} className="adjust-leave">
      <h3>{t("leave.adjustTitle")} · {year}</h3>
      <input type="hidden" name="employeeId" value={employeeId} />
      <input type="hidden" name="year" value={year} />
      <div className="adj-grid">
        <label className="field"><span>{t("leave.type")}</span>
          <select className="select" name="leaveTypeId" required defaultValue="">
            <option value="" disabled>—</option>
            {types.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}
          </select>
        </label>
        <label className="field"><span>{t("leave.adjustDays")}</span><input className="input" name="days" type="number" step={0.5} required /></label>
        <label className="field adj-reason"><span>{t("leave.adjustReason")}</span><input className="input" name="reason" required minLength={5} maxLength={200} /></label>
        <Submit className="btn p">{t("leave.adjustSave")}</Submit>
      </div>
      <p className="hint">{t("leave.adjustHint", { side })}</p>
      {s?.ok && <div className="notice" role="status">{s.ok}</div>}
      {s?.error && <div className="notice err" role="alert">{s.error}</div>}
    </form>
  );
}
