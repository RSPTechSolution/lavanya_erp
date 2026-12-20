import type { Lang, Phrase } from "./langs";
import { common } from "./messages/common";
import { slip } from "./messages/slip";
import { nav } from "./messages/nav";

export type { Lang, Phrase } from "./langs";

export const MESSAGES = { ...common, ...slip, ...nav } satisfies Record<string, Phrase>;

export type MsgKey = keyof typeof MESSAGES;
export type Vars = Record<string, string | number>;

/** The phrase in `lang`, with `{name}` placeholders filled. An empty translation falls back to English. */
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

/** "दिसंबर 2026"; digits stay 0–9 in every language. */
export function monthIn(lang: Lang, year: number, month: number): string {
  return `${MONTHS[lang][month - 1]} ${year}`;
}

export function monthNames(lang: Lang): string[] {
  return MONTHS[lang];
}
