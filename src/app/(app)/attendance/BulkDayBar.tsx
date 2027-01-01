"use client";
import { DateField } from "@/components/DateField";
import { useActionState, useEffect, useRef, useState } from "react";
import { bulkDayAction } from "./actions";
import { Submit } from "@/components/Submit";
import { toast } from "@/components/Toasts";
import { useT } from "@/i18n/client";
import { useTicked, matchingBoxesOf, clearTicks, announceTicks } from "@/components/bulk/useTicked";

export const DAY_FORM = "bulk-att";
const STATUSES = ["P", "HD", "A", "WO", "H"] as const;

/**
 * The day register's bulk bar: Mark as (a status, a leave type, or From punches) for the ticked people on this day,
 * and Add leave over a date range. Both ask first; the answer comes as a toast.
 */
export function BulkDayBar({ date, locked, types }: { date: string; locked: boolean; types: { id: number; code: string; name: string }[] }) {
  const { t } = useT();
  const { n, shown, shownTicked, matching } = useTicked(DAY_FORM);
  const [s, action] = useActionState(bulkDayAction, undefined);
  const status = useRef<HTMLSelectElement>(null);
  const [range, setRange] = useState(false);
  const off = n ? 0 : -1;
  const more = shown > 0 && shownTicked === shown && matching > n;

  useEffect(() => {
    if (!s) return;
    if (s.done) { toast(s.done); clearTicks(DAY_FORM); setRange(false); }
    if (s.error) toast(s.error, "err");
  }, [s]);

  function ask(e: React.FormEvent<HTMLFormElement>) {
    const op = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value;
    const sel = status.current;
    const msg = op === "range" ? null
      : sel?.value === "AUTO" ? t("bulk.confirmAuto", { n })
      : t("bulk.confirmMark", { n, s: sel?.selectedOptions[0]?.text ?? "" });
    if (!n || (msg && !confirm(msg))) e.preventDefault();
  }

  return (
    <form id={DAY_FORM} action={action} className={`bulk-bar multi${n ? " on" : ""}`} aria-hidden={!n} onSubmit={ask}>
      <input type="hidden" name="date" value={date} />
      <b role="status" key={n} className="bb-count">{t("emps.selected", { n })}</b>
      {more && <button type="button" className="btn sm ghost" tabIndex={off} onClick={() => { for (const b of matchingBoxesOf(DAY_FORM)) b.checked = true; announceTicks(); }}>{t("list.selectAllMatching", { n: matching })}</button>}
      <span className="sp" />
      <label className="bb-field">
        <span>{t("bulk.markAs")}</span>
        <select ref={status} className="select" name="status" defaultValue="P" disabled={locked} tabIndex={off}>
          {STATUSES.map((x) => <option key={x} value={x}>{t(`common.status.${x}`)}</option>)}
          {types.length > 0 && <optgroup label={t("leave.types")}>{types.map((o) => <option key={o.id} value={`L:${o.id}`}>{o.code} · {o.name}</option>)}</optgroup>}
          {types.length > 0 && <optgroup label={t("leave.halfTypes")}>{types.map((o) => <option key={o.id} value={`HD:${o.id}`}>½ {o.code} · {o.name}</option>)}</optgroup>}
          <option value="AUTO">{t("att.fromPunches")}</option>
        </select>
      </label>
      <Submit className="btn sm p" name="op" value="mark" disabled={locked} tabIndex={off}>{t("bulk.apply")}</Submit>
      {types.length > 0 && (
        <div className="bb-pop">
          <button type="button" className="btn sm" tabIndex={off} disabled={locked} aria-expanded={range} onClick={() => setRange((o) => !o)}>{t("bulk.addLeave")} <span aria-hidden>▾</span></button>
          {range && (
            <div className="bb-pop-box bb-range">
              <label className="field"><span>{t("leave.type")}</span>
                <select className="select" name="leaveTypeId" defaultValue={types[0].id}>{types.map((o) => <option key={o.id} value={o.id}>{o.code} · {o.name}</option>)}</select>
              </label>
              <label className="field"><span>{t("leave.from")}</span><DateField name="from" defaultValue={date} required /></label>
              <label className="field"><span>{t("leave.to")}</span><DateField name="to" defaultValue={date} required /></label>
              <Submit className="btn sm p" name="op" value="range">{t("leave.mark")}</Submit>
            </div>
          )}
        </div>
      )}
      <button type="button" className="btn sm ghost" tabIndex={off} onClick={() => clearTicks(DAY_FORM)}>{t("emps.clearSelection")}</button>
    </form>
  );
}
