"use client";
import { keepValues } from "@/components/keepForm";
import { useActionState } from "react";
import { saveDay } from "./actions";

const LABEL: Record<string, [string, string]> = {
  P: ["Present", "chip"], A: ["Absent", "chip g"], HD: ["Half day", "chip y"], L: ["Leave", "chip g"],
  WO: ["Weekly off", "chip g"], H: ["Holiday", "chip g"], MP: ["Missed punch", "chip o"],
};

export type DayRowData = {
  employeeId: number; empCode: string; name: string; department: string | null;
  shift: { name: string; start: string; end: string; night: boolean } | null;
  inTime: string; outTime: string; worked: string; status: string | null; override: boolean; late: number; ot: string; remarks: string;
};

export function StatusChip({ status, late, ot }: { status: string | null; late?: number; ot?: string }) {
  if (!status) return <span className="chip g">No punch</span>;
  const [l, c] = LABEL[status] ?? [status, "chip g"];
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 4, maxWidth: 170 }}>
      <span className={c}>{l}</span>
      {late ? <span className="chip y">Late {late} min</span> : null}
      {ot ? <span className="chip">OT {ot}</span> : null}
    </span>
  );
}

export function DayRow({ r, date, locked }: { r: DayRowData; date: string; locked: boolean }) {
  const [s, action, pending] = useActionState(saveDay, undefined);
  const fid = `day-${r.employeeId}`;
  return (
    <tr>
      <td><span className="code">{r.empCode}</span></td>
      <td>
        <b style={{ fontWeight: 600 }}>{r.name}</b>
        <div className="muted" style={{ fontSize: 12, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          {r.department ?? ""}
          {r.shift && r.shift.name !== "General" && (
            <span className={r.shift.night ? "chip shift-night" : "chip"} title={r.shift.night ? "Shift crosses midnight: an out-time before the in-time is the next morning" : undefined}>
              {r.shift.night ? "☾ " : ""}{r.shift.name} · {r.shift.start}–{r.shift.end}
            </span>
          )}
        </div>
      </td>
      <td><input form={fid} className="input sm" type="time" name="in" defaultValue={r.inTime} disabled={locked} style={{ width: 124, padding: "0 8px" }} aria-label={`In time for ${r.name}`} /></td>
      <td><input form={fid} className="input sm" type="time" name="out" defaultValue={r.outTime} disabled={locked} style={{ width: 124, padding: "0 8px" }} aria-label={`Out time for ${r.name}`} /></td>
      <td className="t">{r.worked}</td>
      <td><StatusChip status={r.status} late={r.late} ot={r.ot} />{r.override && <span className="muted" style={{ fontSize: 11.5, marginLeft: 6 }}>set by hand</span>}</td>
      <td>
        <select form={fid} name="status" className="select" defaultValue={r.override && r.status ? r.status : "AUTO"} disabled={locked} style={{ height: 32, width: 124, fontSize: 13, padding: "0 8px" }} aria-label={`Status for ${r.name}`}>
          <option value="AUTO">From punches</option><option value="P">Present</option><option value="HD">Half day</option><option value="L">Paid leave</option><option value="A">Absent</option><option value="WO">Weekly off</option><option value="H">Holiday</option>
        </select>
      </td>
      <td>
        <form id={fid} onSubmit={keepValues(action)} style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input type="hidden" name="employeeId" value={r.employeeId} /><input type="hidden" name="date" value={date} />
          <input className="input sm" name="remarks" defaultValue={r.remarks} placeholder="Note" disabled={locked} style={{ width: 96 }} aria-label={`Note for ${r.name}`} />
          <button className="btn sm" disabled={pending || locked}>{pending ? "…" : "Save"}</button>
          {s?.ok && <span className="chip" role="status">Saved</span>}
          {s?.error && <span className="chip r" role="alert">{s.error}</span>}
        </form>
      </td>
    </tr>
  );
}
