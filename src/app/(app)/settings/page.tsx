import { Submit } from "@/components/Submit";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { getSettingsMap, DEFAULT_SETTINGS } from "@/lib/settings";
import { audit } from "@/lib/audit";
import { LANGS, LANG_NAMES, toLang } from "@/i18n/langs";
import { getT } from "@/i18n/server";
import { weekdayNames, type MsgKey } from "@/i18n";
import { redirect } from "next/navigation";
import { Fragment } from "react";
import { termRows, saveTerms, type TermRow } from "@/lib/names/terms";
import { setTheme, toTheme, THEMES } from "@/lib/theme";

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

/** Theme: each card is its own submit button, so switching (or going back) is one click. */
async function saveTheme(form: FormData) {
  "use server";
  const me = await requireAdmin();
  await setTheme(me.id, String(form.get("ui.theme") ?? ""));
  revalidatePath("/", "layout");
}

/** The Hindi and Punjabi boxes of the departments and designations list. */
async function saveWords(form: FormData) {
  "use server";
  const me = await requireAdmin();
  const rows: TermRow[] = [];
  for (let i = 0; form.has(`t${i}.en`); i++) {
    const kind = String(form.get(`t${i}.kind`));
    if (kind !== "department" && kind !== "designation") continue;
    rows.push({ kind, en: String(form.get(`t${i}.en`) ?? ""), hi: String(form.get(`t${i}.hi`) ?? ""), pa: String(form.get(`t${i}.pa`) ?? "") });
  }
  await saveTerms(rows);
  await audit(me.id, "Term", 0, "UPDATE", { rows: rows.length });
  revalidatePath("/settings");
  redirect("/settings?words=saved#words");
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ words?: string }> }) {
  await requireAdmin();
  const { lang, t } = await getT();
  const s = await getSettingsMap();
  const { words } = await searchParams;
  const terms = await termRows();
  const hint = (h: string) => (/^[\d.]+ = /.test(h) ? h : t(h as MsgKey));
  return (
    <>
      <div className="ph-head"><div><h1>{t("nav.settings")}</h1><div className="sub">{t("set.sub")}</div></div>
        <a className="btn" href="/api/wording" title={t("set.wordingHint")}>{t("set.wording")}</a></div>
      <section className="panel" id="theme">
        <div className="panel-h"><h2>{t("set.theme")}</h2><span className="m">{t("set.themeHint")}</span></div>
        <form action={saveTheme} className="panel-b theme-picks">
          {THEMES.map((th) => {
            const on = toTheme(s["ui.theme"]) === th;
            return (
              <button key={th} type="submit" name="ui.theme" value={th} className={`theme-pick tp-${th}${on ? " on" : ""}`} aria-pressed={on}>
                <span className="tp-swatch" aria-hidden="true"><i /><i /><i /></span>
                <span className="tp-text"><b>{t(th === "forge" ? "set.themeForge" : "set.themeAurora")}</b><small>{t(th === "forge" ? "set.themeForgeSub" : "set.themeAuroraSub")}</small></span>
                {on && <span className="chip tp-on">{t("set.themeOn")}</span>}
              </button>
            );
          })}
        </form>
      </section>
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
      <section className="panel" id="words" style={{ marginTop: 18 }}>
        <div className="panel-h"><h2>{t("set.terms")}</h2></div>
        <form action={saveWords} className="panel-b">
          <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>{t("set.termsHint")}</p>
          {words === "saved" && <div className="notice" style={{ marginBottom: 14 }}>{t("set.termsSaved")}</div>}
          {terms.length === 0 ? (
            <p className="muted">{t("set.termsNone")}</p>
          ) : (
            <div className="tbl-wrap"><table className="tbl">
              <thead><tr><th>{t("set.english")}</th><th>{t("set.hindi")}</th><th>{t("set.punjabi")}</th></tr></thead>
              <tbody>
                {terms.map((r, i) => (
                  <Fragment key={`${r.kind}-${r.en}`}>
                    {(i === 0 || terms[i - 1].kind !== r.kind) && (
                      <tr><th colSpan={3} style={{ textAlign: "left" }}>{t(r.kind === "department" ? "set.department" : "set.designation")}</th></tr>
                    )}
                    <tr>
                      <td>{r.en}<input type="hidden" name={`t${i}.kind`} value={r.kind} /><input type="hidden" name={`t${i}.en`} value={r.en} /></td>
                      <td><input className="input" name={`t${i}.hi`} defaultValue={r.hi} lang="hi" aria-label={`${r.en} · ${t("set.hindi")}`} /></td>
                      <td><input className="input" name={`t${i}.pa`} defaultValue={r.pa} lang="pa" aria-label={`${r.en} · ${t("set.punjabi")}`} /></td>
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            </table></div>
          )}
          {terms.length > 0 && <div style={{ marginTop: 14 }}><Submit className="btn p">{t("set.termsSave")}</Submit></div>}
        </form>
      </section>
    </>
  );
}
