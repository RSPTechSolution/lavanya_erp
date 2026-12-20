export type Lang = "en" | "hi" | "pa";

export const LANGS: readonly Lang[] = ["en", "hi", "pa"] as const;

export const LANG_NAMES: Record<Lang, string> = { en: "English", hi: "हिन्दी", pa: "ਪੰਜਾਬੀ" };

/** Short labels for the switch in the side bar. */
export const LANG_SHORT: Record<Lang, string> = { en: "EN", hi: "हिं", pa: "ਪੰ" };

const ALIASES: Record<string, Lang> = {
  en: "en", english: "en",
  hi: "hi", hindi: "hi", "हिन्दी": "hi", "हिंदी": "hi",
  pa: "pa", punjabi: "pa", "ਪੰਜਾਬੀ": "pa",
};

/** Reads a language code or name (any case); anything else gives `fallback`. */
export function toLang(v: unknown, fallback: Lang): Lang {
  if (typeof v !== "string") return fallback;
  return ALIASES[v.trim().toLowerCase()] ?? fallback;
}

export type Phrase = { en: string; hi: string; pa: string };

/** A language code or name read as en/hi/pa; anything else (including empty) gives null. */
export function langOrNull(v: unknown): Lang | null {
  if (typeof v !== "string") return null;
  return ALIASES[v.trim().toLowerCase()] ?? null;
}
