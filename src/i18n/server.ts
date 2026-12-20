import { toLang, type Lang } from "./langs";

/** The slip language of an employee: their own, else Settings slip.language, else English. */
export function slipLangOf(emp: { slipLanguage: string | null }, settings: Record<string, string>): Lang {
  return toLang(emp.slipLanguage, toLang(settings["slip.language"], "en"));
}

/** The screen language of a user: their own, else Settings ui.language, else English. */
export function userLangOf(user: { language?: string | null }, settings: Record<string, string>): Lang {
  return toLang(user.language, toLang(settings["ui.language"], "en"));
}
