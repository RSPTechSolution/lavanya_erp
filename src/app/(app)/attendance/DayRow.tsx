"use client";
import { keepValues } from "@/components/keepForm";
import { useActionState } from "react";
import { saveDay } from "./actions";
import { useT } from "@/i18n/client";
import type { MsgKey } from "@/i18n";

const CHIP: Record<string, string> = { P: "chip", A: "chip g", HD: "chip y", L: "chip g", WO: "chip g", H: "chip g", MP: "chip o" };
const STATUSES = ["P", "HD", "L", "A", "WO", "H"] as const;

export type DayRowData = {
  employeeId: number; empCode: string; name: string; department: string | null;
  shift: { name: string; start: string; end: string; night: boolean } | null;
  inTime: string; outTime: string; worked: string; status: string | null; override: boolean; late: number; ot: string; remarks: string;
};

export function StatusChip({ status, late, ot }: { status: string | null; late?: number; ot?: string }) {
  const { t } = useT();
  if (!status) return <span className="chip g">{t("att.noPunch")}</span>;
  const c = CHIP[status] ?? "chip g";
  const l = status in CHIP ? t(`common.status.${status}` as MsgKey) : status;
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 4, maxWidth: 170 }}>
      <span className={c}>{l}</span>
      {late ? <span className="chip y">{t("att.lateMin", { n: late })}</span> : null}
      {ot ? <span className="chip">OT {ot}</span> : null}
    </span>
  );
}

export function DayRow({ r, date, locked }: { r: DayRowData; date: string; locked: boolean }) {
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
      <td><StatusChip status={r.status} late={r.late} ot={r.ot} />{r.override && <span className="muted" style={{ fontSize: 11.5, marginLeft: 6 }}>{t("att.byHand")}</span>}</td>
      <td>
        <select form={fid} name="status" className="select" defaultValue={r.override && r.status ? r.status : "AUTO"} disabled={locked} style={{ height: 32, width: 124, fontSize: 13, padding: "0 8px" }} aria-label={t("att.statusFor", { name: r.name })}>
          <option value="AUTO">{t("att.fromPunches")}</option>{STATUSES.map((x) => <option key={x} value={x}>{t(`common.status.${x}`)}</option>)}
        </select>
      </td>
      <td>
        <form id={fid} onSubmit={keepValues(action)} style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input type="hidden" name="employeeId" value={r.employeeId} /><input type="hidden" name="date" value={date} />
          <input className="input sm" name="remarks" defaultValue={r.remarks} placeholder={t("att.note")} disabled={locked} style={{ width: 96 }} aria-label={t("att.noteFor", { name: r.name })} />
          <button className="btn sm" disabled={pending || locked} aria-busy={pending}>{pending ? "…" : t("common.save")}</button>
          {s?.ok && <span className="chip" role="status">{t("att.saved")}</span>}
          {s?.error && <span className="chip r" role="alert">{s.error}</span>}
        </form>
      </td>
    </tr>
  );
}
