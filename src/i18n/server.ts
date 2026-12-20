import { toLang, type Lang } from "./langs";

/** The slip language of an employee: their own, else Settings slip.language, else English. */
export function slipLangOf(emp: { slipLanguage: string | null }, settings: Record<string, string>): Lang {
  return toLang(emp.slipLanguage, toLang(settings["slip.language"], "en"));
}

/** The language of one slip download: a valid ?lang wins, else the employee's slip language. */
export function slipLangFor(query: string | null | undefined, emp: { slipLanguage: string | null }, settings: Record<string, string>): Lang {
  return toLang(query, slipLangOf(emp, settings));
}

/** The screen language of a user: their own, else Settings ui.language, else English. */
export function userLangOf(user: { language?: string | null }, settings: Record<string, string>): Lang {
  return toLang(user.language, toLang(settings["ui.language"], "en"));
}
