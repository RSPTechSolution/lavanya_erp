"use client";
import { keepValues } from "@/components/keepForm";
import { useActionState, useEffect, useRef, useState } from "react";
import { saveDay } from "./actions";
import { useT } from "@/i18n/client";
import type { MsgKey } from "@/i18n";
import { LeaveRange, type LeaveOption } from "./LeaveRange";
import { BusyButton } from "@/components/Submit";
import { toast } from "@/components/Toasts";
import { Icon } from "@/components/Icon";

const CHIP: Record<string, string> = { P: "chip", A: "chip g", HD: "chip y", L: "chip g", WO: "chip g", H: "chip g", MP: "chip o" };
const STATUSES = ["P", "HD", "A", "WO", "H"] as const;

export type DayRowData = {
  employeeId: number; empCode: string; name: string; department: string | null;
  /** The English name and department, so search finds a person in any screen language. */
  englishName: string; englishDepartment: string | null;
  shift: { name: string; start: string; end: string; night: boolean } | null;
  inTime: string; outTime: string; worked: string; status: string | null; override: boolean; late: number; ot: string; remarks: string;
  /** The leave type on an L or HD day; null = none (or Leave without a type). */
  leaveTypeId: number | null; leaveCode: string | null;
};

export function StatusChip({ status, late, ot, leaveCode }: { status: string | null; late?: number; ot?: string; leaveCode?: string | null }) {
  const { t } = useT();
  if (!status) return <span className="chip g">{t("att.noPunch")}</span>;
  const c = CHIP[status] ?? "chip g";
  const l = status in CHIP ? t(`common.status.${status}` as MsgKey) : status;
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 4, maxWidth: 170 }}>
      <span className={c}>{l}</span>
      {leaveCode ? <span className="chip leave-code">{status === "HD" ? "½ " : ""}{leaveCode}</span> : null}
      {late ? <span className="chip y">{t("att.lateMin", { n: late })}</span> : null}
      {ot ? <span className="chip">OT {ot}</span> : null}
    </span>
  );
}

/** The dropdown value for the day as it stands: a leave type rides along as "L:<id>" or "HD:<id>". */
function chosen(r: DayRowData): string {
  if (!r.override || !r.status) return "AUTO";
  if ((r.status === "L" || r.status === "HD") && r.leaveTypeId != null) return `${r.status}:${r.leaveTypeId}`;
  return r.status;
}

export function DayRow({ r, date, locked, leave }: { r: DayRowData; date: string; locked: boolean; leave: LeaveOption[] }) {
  const [s, action, pending] = useActionState(saveDay, undefined);
  const { t } = useT();
  const fid = `day-${r.employeeId}`;
  const row = useRef<HTMLTableRowElement>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState(r.remarks);

  // A save that went through: a toast and a short glow on the row.
  useEffect(() => {
    if (!s?.ok) return;
    toast(t("att.savedFor", { name: r.name }));
    const tr = row.current;
    if (!tr) return;
    tr.classList.remove("just-saved");
    void tr.offsetWidth;
    tr.classList.add("just-saved");
    const id = setTimeout(() => tr.classList.remove("just-saved"), 1200);
    return () => clearTimeout(id);
  }, [s, r.name, t]);

  return (
    <tr ref={row} data-row={r.employeeId} className="day-row">
      <td className="pick-cell"><input type="checkbox" className="pick" name="ids" value={r.employeeId} form="bulk-att" disabled={locked} aria-label={t("emps.selectRow", { name: r.name })} /></td>
      <td className="dr-who">
        <div className="dr-name"><span className="code">{r.empCode}</span><b>{r.name}</b></div>
        <div className="dr-sub">
          {r.department ?? ""}
          {r.shift && r.shift.name !== "General" && (
            <span className={r.shift.night ? "chip shift-night" : "chip"} title={r.shift.night ? t("att.nightShift") : undefined}>
              {r.shift.night ? "☾ " : ""}{r.shift.name} · {r.shift.start}–{r.shift.end}
            </span>
          )}
        </div>
      </td>
      <td>
        <div className="dr-times">
        <input form={fid} className="input sm" type="time" name="in" defaultValue={r.inTime} disabled={locked} aria-label={t("att.inFor", { name: r.name })} />
        <span aria-hidden>–</span>
        <input form={fid} className="input sm" type="time" name="out" defaultValue={r.outTime} disabled={locked} aria-label={t("att.outFor", { name: r.name })} />
        </div>
      </td>
      <td className="t dr-worked">{r.worked}</td>
      <td className="dr-result"><StatusChip status={r.status} late={r.late} ot={r.ot} leaveCode={r.leaveCode} /></td>
      <td className="dr-status">
        <select form={fid} name="status" className="select" defaultValue={chosen(r)} disabled={locked} aria-label={t("att.statusFor", { name: r.name })}>
          <option value="AUTO">{t("att.fromPunches")}</option>{STATUSES.map((x) => <option key={x} value={x}>{t(`common.status.${x}`)}</option>)}
          {r.status === "L" && r.leaveTypeId == null && <option value="L">{t("leave.untyped")}</option>}
          {leave.length > 0 && (
            <optgroup label={t("leave.types")}>
              {leave.map((o) => <option key={o.id} value={`L:${o.id}`} disabled={o.left < 1 && !(r.status === "L" && r.leaveTypeId === o.id)}>{t("leave.left", { code: o.code, left: o.left })}</option>)}
            </optgroup>
          )}
          {leave.length > 0 && (
            <optgroup label={t("leave.halfTypes")}>
              {leave.map((o) => <option key={o.id} value={`HD:${o.id}`} disabled={o.left < 0.5 && !(r.status === "HD" && r.leaveTypeId === o.id)}>{t("leave.halfLeft", { code: o.code, left: o.left })}</option>)}
            </optgroup>
          )}
        </select>
      </td>
      <td className="dr-acts">
        <div className="row-acts">
          <LeaveRange employeeId={r.employeeId} name={r.name} date={date} options={leave} disabled={locked} compact />
          <div className="dr-note">
            <button type="button" className={`btn sm icon-btn${note ? " has-note" : ""}`} disabled={locked} aria-expanded={noteOpen}
              aria-label={t("att.noteFor", { name: r.name })} title={note || t("att.note")} onClick={() => setNoteOpen((o) => !o)}>
              <Icon name="note" size={15} />
            </button>
            <div className="dr-note-pop" hidden={!noteOpen}>
              <input form={fid} className="input sm" name="remarks" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("att.note")} disabled={locked}
                aria-label={t("att.noteFor", { name: r.name })} onKeyDown={(e) => { if (e.key === "Escape") setNoteOpen(false); }} autoFocus={noteOpen} />
            </div>
          </div>
          <form id={fid} onSubmit={(e) => { setNoteOpen(false); keepValues(action)(e); }}>
            <input type="hidden" name="employeeId" value={r.employeeId} /><input type="hidden" name="date" value={date} />
            <BusyButton className="btn sm" pending={pending} disabled={locked}>{t("common.save")}</BusyButton>
          </form>
          {s?.error && <span className="chip r" role="alert">{s.error}</span>}
        </div>
      </td>
    </tr>
  );
}
