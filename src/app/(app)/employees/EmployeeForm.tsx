"use client";
import { DateField } from "@/components/DateField";
import { keepValues } from "@/components/keepForm";
import { BusyButton } from "@/components/Submit";
import { useActionState } from "react";
import { saveEmployee, type FormState } from "./actions";
import { LANGS, LANG_NAMES } from "@/i18n/langs";
import { useT } from "@/i18n/client";

type E = Record<string, unknown> & { id?: number };
const d = (v: unknown) => (v ? new Date(v as string).toISOString().slice(0, 10) : "");

function F({ name, label, e, s, type = "text", cls = "", lang }: { name: string; label: string; e: E; s: FormState; type?: string; cls?: string; lang?: string }) {
  const err = s?.fieldErrors?.[name];
  const v = type === "date" ? d(e[name]) : ((e[name] as string) ?? "");
  return (
    <div className={`field ${cls}`}>
      <label htmlFor={`f-${name}`}>{label}</label>
      {type === "date"
        ? <DateField id={`f-${name}`} name={name} defaultValue={v} aria-invalid={!!err} clearable />
        : <input className="input" id={`f-${name}`} name={name} type={type} defaultValue={v} aria-invalid={!!err} lang={lang} />}
      {err && <span className="err">{err}</span>}
    </div>
  );
}

/** One form holds every field; tabs only hide groups, so saving from one tab never blanks the others. */
export function EmployeeForm({ employee, shifts, role, section }: { employee: E; shifts: { id: number; name: string }[]; role: "ADMIN" | "HR"; section: "personal" | "statutory" | "bank" | "all" }) {
  const [s, action, pending] = useActionState(saveEmployee, undefined);
  const { t } = useT();
  const e = employee;
  const show = (x: string) => section === "all" || section === x;
  return (
    <form onSubmit={keepValues(action)} className="panel-b" style={{ paddingTop: 16 }}>
      {e.id && <input type="hidden" name="id" value={e.id} />}
      {s?.error && <div className="notice err" style={{ marginBottom: 14 }}>{s.error}</div>}
      {s?.ok && <div className="notice" style={{ marginBottom: 14 }}>{s.ok}</div>}
      <div className="form-grid" style={{ display: show("personal") ? undefined : "none" }}>
        <F name="empCode" label={t("emp.code")} e={e} s={s} />
        <F name="name" label={t("profile.fullName")} e={e} s={s} cls="wide" />
        <F name="fatherName" label={t("emp.fatherName")} e={e} s={s} />
        <F name="nameHi" label={t("emp.nameHi")} e={e} s={s} lang="hi" />
        <F name="namePa" label={t("emp.namePa")} e={e} s={s} lang="pa" />
        <F name="fatherNameHi" label={t("emp.fatherNameHi")} e={e} s={s} lang="hi" />
        <F name="fatherNamePa" label={t("emp.fatherNamePa")} e={e} s={s} lang="pa" />
        <p className="muted full" style={{ margin: 0, fontSize: 12.5 }}>{t("emp.namesHint")}</p>
        <F name="dob" label={t("emp.dob")} e={e} s={s} type="date" />
        <div className="field"><label htmlFor="f-gender">{t("emp.gender")}</label><select className="select" id="f-gender" name="gender" defaultValue={(e.gender as string) ?? ""}><option value="">—</option><option value="Male">{t("emp.male")}</option><option value="Female">{t("emp.female")}</option><option value="Other">{t("emp.other")}</option></select></div>
        <F name="doj" label={t("emp.doj")} e={e} s={s} type="date" />
        <F name="dol" label={t("emp.dol")} e={e} s={s} type="date" />
        <F name="mobile" label={t("profile.mobile")} e={e} s={s} />
        <F name="department" label={t("emp.department")} e={e} s={s} />
        <F name="designation" label={t("profile.designation")} e={e} s={s} />
        <div className="field"><label htmlFor="f-shift">{t("emp.shift")}</label><select className="select" id="f-shift" name="shiftId" defaultValue={(e.shiftId as number) ?? ""}><option value="">{t("emp.defaultShift")}</option>{shifts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
        <F name="address" label={t("emp.address")} e={e} s={s} cls="full" />
        <F name="deviceUserId" label={t("emp.deviceId")} e={e} s={s} />
        <div className="field"><label htmlFor="f-slipLanguage">{t("emp.slipLanguage")}</label><select className="select" id="f-slipLanguage" name="slipLanguage" defaultValue={(e.slipLanguage as string) ?? ""}><option value="">{t("emp.companyDefault")}</option>{LANGS.map((l) => <option key={l} value={l}>{LANG_NAMES[l]}</option>)}</select>{s?.fieldErrors?.slipLanguage && <span className="err">{s.fieldErrors.slipLanguage}</span>}</div>
        <div className="field" style={{ justifyContent: "end" }}><label className="check"><input type="checkbox" name="active" defaultChecked={e.active !== false} /> {t("emp.activeEmployee")}</label></div>
      </div>
      <div className="form-grid" style={{ display: show("statutory") ? undefined : "none", marginTop: section === "all" ? 18 : 0 }}>
        <F name="uan" label={t("emp.uan")} e={e} s={s} />
        <F name="pfNo" label={t("emp.pfNo")} e={e} s={s} />
        <F name="esiIp" label={t("emp.esiIp")} e={e} s={s} />
        <F name="pan" label="PAN" e={e} s={s} />
        <F name="aadhaar" label={t("emp.aadhaar")} e={e} s={s} />
        <div />
        {role === "HR" ? (
          <><input type="hidden" name="pfEsiCovered" value="on" /><span className="check muted">{t("emp.coveredHr")}</span></>
        ) : (
          <label className="check"><input type="checkbox" name="pfEsiCovered" defaultChecked={e.pfEsiCovered !== false} /> {t("emp.coveredAdmin")}</label>
        )}
        <label className="check"><input type="checkbox" name="pfApplicable" defaultChecked={e.pfApplicable !== false} /> {t("emp.deductPf")}</label>
        <label className="check"><input type="checkbox" name="esiApplicable" defaultChecked={e.esiApplicable !== false} /> {t("emp.deductEsi")}</label>
      </div>
      <div className="form-grid" style={{ display: show("bank") ? undefined : "none", marginTop: section === "all" ? 18 : 0 }}>
        <F name="bankName" label={t("emp.bankName")} e={e} s={s} />
        <F name="accountNo" label={t("emp.accountNo")} e={e} s={s} />
        <F name="ifsc" label="IFSC" e={e} s={s} />
      </div>
      <div style={{ marginTop: 18, display: "flex", gap: 10 }}><BusyButton className="btn p" pending={pending}>{pending ? t("common.saving") : e.id ? t("emp.saveChanges") : t("emp.create")}</BusyButton></div>
    </form>
  );
}
