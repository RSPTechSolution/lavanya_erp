import type { Lang, Phrase } from "./langs";
import { common } from "./messages/common";
import { slip } from "./messages/slip";
import { nav } from "./messages/nav";
import { auth } from "./messages/auth";
import { admin } from "./messages/admin";
import { employees } from "./messages/employees";
import { attendance } from "./messages/attendance";
import { payroll } from "./messages/payroll";
import { devices } from "./messages/devices";
import { dash } from "./messages/dash";
import { reports } from "./messages/reports";
import { leave } from "./messages/leave";

export type { Lang, Phrase } from "./langs";

export const MESSAGES = { ...common, ...slip, ...nav, ...auth, ...admin, ...employees, ...attendance, ...payroll, ...devices, ...dash, ...reports, ...leave } satisfies Record<string, Phrase>;

export type MsgKey = keyof typeof MESSAGES;
export type Vars = Record<string, string | number>;

/** The phrase in `lang`, with `{name}` placeholders filled. An empty translation falls back to English. */
/** How a punch was verified (from verifyLabel), in the language; unknown codes stay as they are. */
export function viaIn(lang: Lang, label: string): string {
  const key = `via.${label}`;
  return key in MESSAGES ? t(lang, key as MsgKey) : label;
}

export function t(lang: Lang, key: MsgKey, vars?: Vars): string {
  const p: Phrase = MESSAGES[key];
  const s = (p && (p[lang] || p.en)) ?? String(key);
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}

const MONTHS: Record<Lang, string[]> = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  hi: ["जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"],
  pa: ["ਜਨਵਰੀ", "ਫ਼ਰਵਰੀ", "ਮਾਰਚ", "ਅਪ੍ਰੈਲ", "ਮਈ", "ਜੂਨ", "ਜੁਲਾਈ", "ਅਗਸਤ", "ਸਤੰਬਰ", "ਅਕਤੂਬਰ", "ਨਵੰਬਰ", "ਦਸੰਬਰ"],
};

/** "1 Dec 2026" in English, "1 दिसंबर 2026" / "1 ਦਸੰਬਰ 2026" otherwise; digits stay 0–9. */
export function dateIn(lang: Lang, d: Date | string | null | undefined): string {
  if (!d) return "—";
  const x = new Date(d);
  if (lang === "en") return x.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  return `${x.getDate()} ${MONTHS[lang][x.getMonth()]} ${x.getFullYear()}`;
}

const WEEKDAYS: Record<Lang, string[]> = {
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  hi: ["रविवार", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार"],
  pa: ["ਐਤਵਾਰ", "ਸੋਮਵਾਰ", "ਮੰਗਲਵਾਰ", "ਬੁੱਧਵਾਰ", "ਵੀਰਵਾਰ", "ਸ਼ੁੱਕਰਵਾਰ", "ਸ਼ਨਿੱਚਰਵਾਰ"],
};

export function weekdayNames(lang: Lang): string[] {
  return WEEKDAYS[lang];
}

/** "Saturday, 5 December 2026" / "शनिवार, 5 दिसंबर 2026". */
export function longDateIn(lang: Lang, d: Date): string {
  return `${WEEKDAYS[lang][d.getDay()]}, ${d.getDate()} ${MONTHS[lang][d.getMonth()]} ${d.getFullYear()}`;
}

/** "दिसंबर 2026"; digits stay 0–9 in every language. */
export function monthIn(lang: Lang, year: number, month: number): string {
  return `${MONTHS[lang][month - 1]} ${year}`;
}

export function monthNames(lang: Lang): string[] {
  return MONTHS[lang];
}
