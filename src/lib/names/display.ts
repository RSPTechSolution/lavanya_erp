import { prisma } from "@/lib/db";
import type { Lang } from "@/i18n/langs";

/** Department and designation words, keyed `${kind}:${english trimmed, lower case}`. */
export type Terms = Map<string, { hi: string | null; pa: string | null }>;
export type TermKind = "department" | "designation";

/** Words most factories use, so the common ones need no typing. A row saved in Settings replaces these. */
export const TERM_WORDS: Record<string, { hi: string; pa: string }> = {
  production: { hi: "उत्पादन", pa: "ਉਤਪਾਦਨ" },
  packing: { hi: "पैकिंग", pa: "ਪੈਕਿੰਗ" },
  store: { hi: "स्टोर", pa: "ਸਟੋਰ" },
  quality: { hi: "गुणवत्ता", pa: "ਗੁਣਵੱਤਾ" },
  maintenance: { hi: "रखरखाव", pa: "ਰੱਖ-ਰਖਾਅ" },
  office: { hi: "कार्यालय", pa: "ਦਫ਼ਤਰ" },
  accounts: { hi: "लेखा", pa: "ਲੇਖਾ" },
  dispatch: { hi: "प्रेषण", pa: "ਡਿਸਪੈਚ" },
  admin: { hi: "प्रशासन", pa: "ਪ੍ਰਸ਼ਾਸਨ" },
  forging: { hi: "फोर्जिंग", pa: "ਫੋਰਜਿੰਗ" },
  machining: { hi: "मशीनिंग", pa: "ਮਸ਼ੀਨਿੰਗ" },
  assembly: { hi: "असेंबली", pa: "ਅਸੈਂਬਲੀ" },
  painting: { hi: "पेंटिंग", pa: "ਪੇਂਟਿੰਗ" },
  grinding: { hi: "ग्राइंडिंग", pa: "ਗ੍ਰਾਈਂਡਿੰਗ" },
  "heat treatment": { hi: "हीट ट्रीटमेंट", pa: "ਹੀਟ ਟ੍ਰੀਟਮੈਂਟ" },
  worker: { hi: "कामगार", pa: "ਕਾਮਾ" },
  helper: { hi: "सहायक", pa: "ਸਹਾਇਕ" },
  operator: { hi: "ऑपरेटर", pa: "ਆਪਰੇਟਰ" },
  supervisor: { hi: "सुपरवाइज़र", pa: "ਸੁਪਰਵਾਈਜ਼ਰ" },
  manager: { hi: "प्रबंधक", pa: "ਪ੍ਰਬੰਧਕ" },
  fitter: { hi: "फिटर", pa: "ਫਿਟਰ" },
  welder: { hi: "वेल्डर", pa: "ਵੈਲਡਰ" },
  electrician: { hi: "बिजली मिस्त्री", pa: "ਬਿਜਲੀ ਮਿਸਤਰੀ" },
  driver: { hi: "चालक", pa: "ਡਰਾਈਵਰ" },
  peon: { hi: "चपरासी", pa: "ਚਪੜਾਸੀ" },
  guard: { hi: "चौकीदार", pa: "ਚੌਕੀਦਾਰ" },
  accountant: { hi: "लेखाकार", pa: "ਲੇਖਾਕਾਰ" },
  clerk: { hi: "लिपिक", pa: "ਕਲਰਕ" },
  turner: { hi: "टर्नर", pa: "ਟਰਨਰ" },
  packer: { hi: "पैकर", pa: "ਪੈਕਰ" },
  cleaner: { hi: "सफ़ाईकर्मी", pa: "ਸਫ਼ਾਈ ਕਰਮਚਾਰੀ" },
  cook: { hi: "रसोइया", pa: "ਰਸੋਈਆ" },
  storekeeper: { hi: "भंडारपाल", pa: "ਸਟੋਰਕੀਪਰ" },
  "store keeper": { hi: "भंडारपाल", pa: "ਸਟੋਰਕੀਪਰ" },
};

export const termKey = (en: string) => en.trim().toLowerCase().replace(/\s+/g, " ");

/** The dictionary for both kinds, then rows saved in Settings on top (a saved row wins, even with an empty field). */
export async function loadTerms(): Promise<Terms> {
  const terms: Terms = new Map();
  for (const kind of ["department", "designation"] as const)
    for (const [en, w] of Object.entries(TERM_WORDS)) terms.set(`${kind}:${en}`, { hi: w.hi, pa: w.pa });
  for (const r of await prisma.term.findMany()) terms.set(`${r.kind}:${termKey(r.en)}`, { hi: r.hi, pa: r.pa });
  return terms;
}

/** The words for showing things in `lang`; nothing to load for English. */
export async function loadTermsFor(lang: Lang): Promise<Terms> {
  return lang === "en" ? new Map() : loadTerms();
}

const filled = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);

/** A department or designation in the language, or the English as written when there is no word for it. */
export function termIn(lang: Lang, kind: TermKind, en: string | null, terms: Terms): string | null {
  if (en == null || lang === "en") return en;
  return filled(terms.get(`${kind}:${termKey(en)}`)?.[lang]) ?? en;
}

export type PersonNames = {
  name: string;
  fatherName?: string | null;
  department?: string | null;
  designation?: string | null;
  nameHi?: string | null;
  namePa?: string | null;
  fatherNameHi?: string | null;
  fatherNamePa?: string | null;
};

/** A copy of the row with name, father's name, department and designation in the language; English where empty. */
export function personIn<T extends PersonNames>(lang: Lang, p: T, terms: Terms): T {
  if (lang === "en") return p;
  const out = { ...p };
  out.name = filled(lang === "hi" ? p.nameHi : p.namePa) ?? p.name;
  if (p.fatherName !== undefined) out.fatherName = filled(lang === "hi" ? p.fatherNameHi : p.fatherNamePa) ?? p.fatherName;
  if (p.department !== undefined) out.department = termIn(lang, "department", p.department ?? null, terms);
  if (p.designation !== undefined) out.designation = termIn(lang, "designation", p.designation ?? null, terms);
  return out;
}

export function localizeRows<T extends PersonNames>(rows: T[], langOf: (r: T) => Lang, terms: Terms): T[] {
  return rows.map((r) => personIn(langOf(r), r, terms));
}
