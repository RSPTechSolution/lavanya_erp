import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { getSettingsMap, DEFAULT_SETTINGS } from "@/lib/settings";
import { audit } from "@/lib/audit";
import { LANGS, LANG_NAMES, toLang } from "@/i18n/langs";

const FIELDS: { key: string; label: string; hint?: string; type?: string }[] = [
  { key: "company.name", label: "Company name" },
  { key: "company.address", label: "Company address", hint: "Printed on salary slips" },
  { key: "company.pfCode", label: "PF establishment code" },
  { key: "company.esiCode", label: "ESI employer code" },
  { key: "pf.rate", label: "PF employee rate", hint: "0.12 = 12%" },
  { key: "pf.ceiling", label: "PF wage ceiling (₹)", hint: "Basic + DA capped at this" },
  { key: "eps.rate", label: "EPS rate (employer)", hint: "0.0833 = 8.33%" },
  { key: "esi.empRate", label: "ESI employee rate", hint: "0.0075 = 0.75%" },
  { key: "esi.erRate", label: "ESI employer rate", hint: "0.0325 = 3.25%" },
  { key: "esi.ceiling", label: "ESI wage ceiling (₹)", hint: "No ESI above this monthly gross" },
  { key: "lwf.employee", label: "Labour Welfare Fund — employee (₹ / month)" },
  { key: "lwf.employer", label: "Labour Welfare Fund — employer (₹ / month)" },
];

async function save(form: FormData) {
  "use server";
  const me = await requireAdmin();
  const before = await getSettingsMap();
  const changes: Record<string, { from: string; to: string }> = {};
  const keys = [...FIELDS.map((f) => f.key), "payroll.dayBasis", "esi.includeOT", "attendance.weeklyOff", "ui.language", "slip.language"];
  for (const key of keys) {
    let value = String(form.get(key) ?? "").trim();
    if (key === "esi.includeOT") value = form.get(key) ? "true" : "false";
    const isLang = key === "ui.language" || key === "slip.language";
    if (isLang) value = toLang(value, "en");
    if (!(key in DEFAULT_SETTINGS)) continue;
    if (key !== "company.name" && key !== "company.address" && key !== "company.pfCode" && key !== "company.esiCode" && key !== "payroll.dayBasis" && key !== "esi.includeOT" && !isLang && isNaN(Number(value))) continue;
    if (before[key] !== value) {
      changes[key] = { from: before[key], to: value };
      await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
    }
  }
  if (Object.keys(changes).length) await audit(me.id, "Setting", 0, "UPDATE", changes);
  revalidatePath("/settings");
}

export default async function SettingsPage() {
  await requireAdmin();
  const s = await getSettingsMap();
  return (
    <>
      <div className="ph-head"><div><h1>Settings</h1><div className="sub">Rates apply the next time a draft is calculated; finalized months keep their figures.</div></div></div>
      <section className="panel">
        <form action={save} className="panel-b" style={{ paddingTop: 18 }}>
          <div className="form-grid">
            {FIELDS.map((f) => (
              <div className="field" key={f.key}><label htmlFor={f.key}>{f.label}</label><input className="input" id={f.key} name={f.key} defaultValue={s[f.key]} />{f.hint && <span className="muted" style={{ fontSize: 12 }}>{f.hint}</span>}</div>
            ))}
            <div className="field"><label htmlFor="basis">Pay day basis</label>
              <select className="select" id="basis" name="payroll.dayBasis" defaultValue={s["payroll.dayBasis"]}><option value="MONTH">Calendar days of the month</option><option value="26">Fixed 26 days</option></select></div>
            <div className="field"><label htmlFor="wo">Weekly off</label>
              <select className="select" id="wo" name="attendance.weeklyOff" defaultValue={s["attendance.weeklyOff"]}>{["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d, i) => <option key={d} value={i}>{d}</option>)}</select></div>
            <div className="field"><label htmlFor="ui-lang">Screen language (default)</label>
              <select className="select" id="ui-lang" name="ui.language" defaultValue={s["ui.language"]}>{LANGS.map((l) => <option key={l} value={l}>{LANG_NAMES[l]}</option>)}</select>
              <span className="muted" style={{ fontSize: 12 }}>For logins that have not picked their own</span></div>
            <div className="field"><label htmlFor="slip-lang">Salary slip language (default)</label>
              <select className="select" id="slip-lang" name="slip.language" defaultValue={s["slip.language"]}>{LANGS.map((l) => <option key={l} value={l}>{LANG_NAMES[l]}</option>)}</select>
              <span className="muted" style={{ fontSize: 12 }}>For employees with no slip language of their own</span></div>
            <label className="check"><input type="checkbox" name="esi.includeOT" defaultChecked={s["esi.includeOT"] === "true"} /> Include overtime in ESI wages</label>
          </div>
          <div style={{ marginTop: 18 }}><button className="btn p">Save settings</button></div>
        </form>
      </section>
    </>
  );
}
