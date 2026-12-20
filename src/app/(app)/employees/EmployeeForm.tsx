"use client";
import { keepValues } from "@/components/keepForm";
import { useActionState } from "react";
import { saveEmployee, type FormState } from "./actions";
import { LANGS, LANG_NAMES } from "@/i18n/langs";

type E = Record<string, unknown> & { id?: number };
const d = (v: unknown) => (v ? new Date(v as string).toISOString().slice(0, 10) : "");

function F({ name, label, e, s, type = "text", cls = "" }: { name: string; label: string; e: E; s: FormState; type?: string; cls?: string }) {
  const err = s?.fieldErrors?.[name];
  const v = type === "date" ? d(e[name]) : ((e[name] as string) ?? "");
  return (
    <div className={`field ${cls}`}>
      <label htmlFor={`f-${name}`}>{label}</label>
      <input className="input" id={`f-${name}`} name={name} type={type} defaultValue={v} aria-invalid={!!err} />
      {err && <span className="err">{err}</span>}
    </div>
  );
}

/** One form holds every field; tabs only hide groups, so saving from one tab never blanks the others. */
export function EmployeeForm({ employee, shifts, role, section }: { employee: E; shifts: { id: number; name: string }[]; role: "ADMIN" | "HR"; section: "personal" | "statutory" | "bank" | "all" }) {
  const [s, action, pending] = useActionState(saveEmployee, undefined);
  const e = employee;
  const show = (x: string) => section === "all" || section === x;
  return (
    <form onSubmit={keepValues(action)} className="panel-b" style={{ paddingTop: 16 }}>
      {e.id && <input type="hidden" name="id" value={e.id} />}
      {s?.error && <div className="notice err" style={{ marginBottom: 14 }}>{s.error}</div>}
      {s?.ok && <div className="notice" style={{ marginBottom: 14 }}>{s.ok}</div>}
      <div className="form-grid" style={{ display: show("personal") ? undefined : "none" }}>
        <F name="empCode" label="Employee code *" e={e} s={s} />
        <F name="name" label="Full name *" e={e} s={s} cls="wide" />
        <F name="fatherName" label="Father's / husband's name" e={e} s={s} />
        <F name="dob" label="Date of birth" e={e} s={s} type="date" />
        <div className="field"><label htmlFor="f-gender">Gender</label><select className="select" id="f-gender" name="gender" defaultValue={(e.gender as string) ?? ""}><option value="">—</option><option>Male</option><option>Female</option><option>Other</option></select></div>
        <F name="doj" label="Date of joining" e={e} s={s} type="date" />
        <F name="dol" label="Date of leaving" e={e} s={s} type="date" />
        <F name="mobile" label="Mobile" e={e} s={s} />
        <F name="department" label="Department" e={e} s={s} />
        <F name="designation" label="Designation" e={e} s={s} />
        <div className="field"><label htmlFor="f-shift">Shift</label><select className="select" id="f-shift" name="shiftId" defaultValue={(e.shiftId as number) ?? ""}><option value="">Default (General)</option>{shifts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
        <F name="address" label="Address" e={e} s={s} cls="full" />
        <F name="deviceUserId" label="eSSL device user ID" e={e} s={s} />
        <div className="field"><label htmlFor="f-slipLanguage">Slip language</label><select className="select" id="f-slipLanguage" name="slipLanguage" defaultValue={(e.slipLanguage as string) ?? ""}><option value="">Company default</option>{LANGS.map((l) => <option key={l} value={l}>{LANG_NAMES[l]}</option>)}</select>{s?.fieldErrors?.slipLanguage && <span className="err">{s.fieldErrors.slipLanguage}</span>}</div>
        <div className="field" style={{ justifyContent: "end" }}><label className="check"><input type="checkbox" name="active" defaultChecked={e.active !== false} /> Active employee</label></div>
      </div>
      <div className="form-grid" style={{ display: show("statutory") ? undefined : "none", marginTop: section === "all" ? 18 : 0 }}>
        <F name="uan" label="UAN (12 digits)" e={e} s={s} />
        <F name="pfNo" label="PF member ID" e={e} s={s} />
        <F name="esiIp" label="ESI IP number (10 digits)" e={e} s={s} />
        <F name="pan" label="PAN" e={e} s={s} />
        <F name="aadhaar" label="Aadhaar" e={e} s={s} />
        <div />
        {role === "HR" ? (
          <><input type="hidden" name="pfEsiCovered" value="on" /><span className="check muted">PF/ESI covered (always on for HR)</span></>
        ) : (
          <label className="check"><input type="checkbox" name="pfEsiCovered" defaultChecked={e.pfEsiCovered !== false} /> PF/ESI covered (visible to HR)</label>
        )}
        <label className="check"><input type="checkbox" name="pfApplicable" defaultChecked={e.pfApplicable !== false} /> Deduct PF</label>
        <label className="check"><input type="checkbox" name="esiApplicable" defaultChecked={e.esiApplicable !== false} /> Deduct ESI (when gross is within ceiling)</label>
      </div>
      <div className="form-grid" style={{ display: show("bank") ? undefined : "none", marginTop: section === "all" ? 18 : 0 }}>
        <F name="bankName" label="Bank name" e={e} s={s} />
        <F name="accountNo" label="Account number" e={e} s={s} />
        <F name="ifsc" label="IFSC" e={e} s={s} />
      </div>
      <div style={{ marginTop: 18, display: "flex", gap: 10 }}><button className="btn p" disabled={pending}>{pending ? "Saving…" : e.id ? "Save changes" : "Create employee"}</button></div>
    </form>
  );
}
