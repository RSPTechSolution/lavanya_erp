"use client";
import { useActionState, useEffect, useRef } from "react";
import { markLeaveRangeAction } from "./actions";
import { Submit } from "@/components/Submit";
import { useT } from "@/i18n/client";

export type LeaveOption = { id: number; code: string; name: string; left: number };

/** "Add leave" for one employee: a type and a date range, in a small dialog. */
export function LeaveRange({ employeeId, name, date, options, disabled }: { employeeId: number; name: string; date: string; options: LeaveOption[]; disabled: boolean }) {
  const { t } = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const [s, action] = useActionState(markLeaveRangeAction, undefined);
  useEffect(() => { if (s?.done) ref.current?.close(); }, [s]);
  if (!options.length) return null;
  return (
    <>
      <button type="button" className="btn sm" disabled={disabled} onClick={() => ref.current?.showModal()} aria-label={t("leave.applyFor", { name })}>{t("leave.apply")}</button>
      {s?.done && <span className="chip" role="status">{s.done}</span>}
      <dialog ref={ref} className="sheet-dlg" aria-labelledby={`lr-${employeeId}`}>
        <form action={action} className="dlg-form">
          <h3 id={`lr-${employeeId}`}>{t("leave.applyFor", { name })}</h3>
          <p className="muted">{t("leave.applyHint")}</p>
          <input type="hidden" name="employeeId" value={employeeId} />
          <label className="field"><span>{t("leave.type")}</span>
            <select className="select" name="leaveTypeId" required defaultValue="">
              <option value="" disabled>—</option>
              {options.map((o) => <option key={o.id} value={o.id}>{o.name} · {t("leave.left", { code: o.code, left: o.left })}</option>)}
            </select>
          </label>
          <div className="dlg-row">
            <label className="field"><span>{t("leave.from")}</span><input className="input" type="date" name="from" defaultValue={date} required /></label>
            <label className="field"><span>{t("leave.to")}</span><input className="input" type="date" name="to" defaultValue={date} required /></label>
          </div>
          <label className="field"><span>{t("leave.remark")}</span><input className="input" name="remarks" maxLength={120} /></label>
          {s?.error && <div className="notice err" role="alert">{s.error}</div>}
          <div className="dlg-actions">
            <button type="button" className="btn" onClick={() => ref.current?.close()}>{t("common.cancel")}</button>
            <Submit className="btn p">{t("leave.mark")}</Submit>
          </div>
        </form>
      </dialog>
    </>
  );
}
