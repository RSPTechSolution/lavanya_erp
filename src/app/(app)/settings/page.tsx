import { Submit } from "@/components/Submit";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { getSettingsMap, DEFAULT_SETTINGS } from "@/lib/settings";
import { audit } from "@/lib/audit";
import { LANGS, LANG_NAMES, toLang } from "@/i18n/langs";
import { getT } from "@/i18n/server";
import { weekdayNames, type MsgKey } from "@/i18n";

// Hints that are only numbers stay as they are; the rest are phrase keys.
const FIELDS: { key: string; label: MsgKey; hint?: MsgKey | `${number} = ${string}`; type?: string }[] = [
  { key: "company.name", label: "set.companyName" },
  { key: "company.address", label: "set.companyAddress", hint: "set.onSlips" },
  { key: "company.pfCode", label: "set.pfCode" },
  { key: "company.esiCode", label: "set.esiCode" },
  { key: "pf.rate", label: "set.pfRate", hint: "0.12 = 12%" },
  { key: "pf.ceiling", label: "set.pfCeiling", hint: "set.pfCeilingHint" },
  { key: "eps.rate", label: "set.epsRate", hint: "0.0833 = 8.33%" },
  { key: "esi.empRate", label: "set.esiEmpRate", hint: "0.0075 = 0.75%" },
  { key: "esi.erRate", label: "set.esiErRate", hint: "0.0325 = 3.25%" },
  { key: "esi.ceiling", label: "set.esiCeiling", hint: "set.esiCeilingHint" },
  { key: "lwf.employee", label: "set.lwfEmployee" },
  { key: "lwf.employer", label: "set.lwfEmployer" },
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
  const { lang, t } = await getT();
  const s = await getSettingsMap();
  const hint = (h: string) => (/^[\d.]+ = /.test(h) ? h : t(h as MsgKey));
  return (
    <>
      <div className="ph-head"><div><h1>{t("nav.settings")}</h1><div className="sub">{t("set.sub")}</div></div>
        <a className="btn" href="/api/wording" title={t("set.wordingHint")}>{t("set.wording")}</a></div>
      <section className="panel">
        <form action={save} className="panel-b" style={{ paddingTop: 18 }}>
          <div className="form-grid">
            {FIELDS.map((f) => (
              <div className="field" key={f.key}><label htmlFor={f.key}>{t(f.label)}</label><input className="input" id={f.key} name={f.key} defaultValue={s[f.key]} />{f.hint && <span className="muted" style={{ fontSize: 12 }}>{hint(f.hint)}</span>}</div>
            ))}
            <div className="field"><label htmlFor="basis">{t("set.dayBasis")}</label>
              <select className="select" id="basis" name="payroll.dayBasis" defaultValue={s["payroll.dayBasis"]}><option value="MONTH">{t("set.calendarDays")}</option><option value="26">{t("set.fixed26")}</option></select></div>
            <div className="field"><label htmlFor="wo">{t("set.weeklyOff")}</label>
              <select className="select" id="wo" name="attendance.weeklyOff" defaultValue={s["attendance.weeklyOff"]}>{weekdayNames(lang).map((d, i) => <option key={d} value={i}>{d}</option>)}</select></div>
            <div className="field"><label htmlFor="ui-lang">{t("set.uiLang")}</label>
              <select className="select" id="ui-lang" name="ui.language" defaultValue={s["ui.language"]}>{LANGS.map((l) => <option key={l} value={l}>{LANG_NAMES[l]}</option>)}</select>
              <span className="muted" style={{ fontSize: 12 }}>{t("set.uiLangHint")}</span></div>
            <div className="field"><label htmlFor="slip-lang">{t("set.slipLang")}</label>
              <select className="select" id="slip-lang" name="slip.language" defaultValue={s["slip.language"]}>{LANGS.map((l) => <option key={l} value={l}>{LANG_NAMES[l]}</option>)}</select>
              <span className="muted" style={{ fontSize: 12 }}>{t("set.slipLangHint")}</span></div>
            <label className="check"><input type="checkbox" name="esi.includeOT" defaultChecked={s["esi.includeOT"] === "true"} /> {t("set.includeOt")}</label>
          </div>
          <div style={{ marginTop: 18 }}><Submit className="btn p">{t("set.save")}</Submit></div>
        </form>
      </section>
    </>
  );
}
