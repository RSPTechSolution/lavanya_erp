"use client";
import { keepValues } from "@/components/keepForm";
import { useActionState } from "react";
import { saveDay } from "./actions";
import { useT } from "@/i18n/client";
import type { MsgKey } from "@/i18n";
import { LeaveRange, type LeaveOption } from "./LeaveRange";

const CHIP: Record<string, string> = { P: "chip", A: "chip g", HD: "chip y", L: "chip g", WO: "chip g", H: "chip g", MP: "chip o" };
const STATUSES = ["P", "HD", "A", "WO", "H"] as const;

export type DayRowData = {
  employeeId: number; empCode: string; name: string; department: string | null;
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
  return (
    <tr>
      <td><span className="code">{r.empCode}</span></td>
      <td>
        <b style={{ fontWeight: 600 }}>{r.name}</b>
        <div className="muted" style={{ fontSize: 12, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          {r.department ?? ""}
          {r.shift && r.shift.name !== "General" && (
            <span className={r.shift.night ? "chip shift-night" : "chip"} title={r.shift.night ? t("att.nightShift") : undefined}>
              {r.shift.night ? "☾ " : ""}{r.shift.name} · {r.shift.start}–{r.shift.end}
            </span>
          )}
        </div>
      </td>
      <td><input form={fid} className="input sm" type="time" name="in" defaultValue={r.inTime} disabled={locked} style={{ width: 124, padding: "0 8px" }} aria-label={t("att.inFor", { name: r.name })} /></td>
      <td><input form={fid} className="input sm" type="time" name="out" defaultValue={r.outTime} disabled={locked} style={{ width: 124, padding: "0 8px" }} aria-label={t("att.outFor", { name: r.name })} /></td>
      <td className="t">{r.worked}</td>
      <td><StatusChip status={r.status} late={r.late} ot={r.ot} leaveCode={r.leaveCode} />{r.override && <span className="muted" style={{ fontSize: 11.5, marginLeft: 6 }}>{t("att.byHand")}</span>}</td>
      <td>
        <select form={fid} name="status" className="select" defaultValue={chosen(r)} disabled={locked} style={{ height: 32, width: 124, fontSize: 13, padding: "0 8px" }} aria-label={t("att.statusFor", { name: r.name })}>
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
      <td>
        <div className="row-acts">
        <LeaveRange employeeId={r.employeeId} name={r.name} date={date} options={leave} disabled={locked} />
        <form id={fid} onSubmit={keepValues(action)} style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input type="hidden" name="employeeId" value={r.employeeId} /><input type="hidden" name="date" value={date} />
          <input className="input sm" name="remarks" defaultValue={r.remarks} placeholder={t("att.note")} disabled={locked} style={{ width: 96 }} aria-label={t("att.noteFor", { name: r.name })} />
          <button className="btn sm" disabled={pending || locked} aria-busy={pending}>{pending ? "…" : t("common.save")}</button>
          {s?.ok && <span className="chip" role="status">{t("att.saved")}</span>}
          {s?.error && <span className="chip r" role="alert">{s.error}</span>}
        </form>
        </div>
      </td>
    </tr>
  );
}
