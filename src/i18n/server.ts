import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getSessionUser } from "@/lib/session";
import { getSettingsMap } from "@/lib/settings";
import { t, type MsgKey, type Vars } from "./index";
import { toLang, langOrNull, type Lang } from "./langs";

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

/** Saves a user's screen language; anything not en/hi/pa saves null (= the company default). */
export async function saveUserLanguage(userId: number, value: unknown): Promise<Lang | null> {
  const language = langOrNull(value);
  const before = await prisma.user.findUnique({ where: { id: userId }, select: { language: true } });
  await prisma.user.update({ where: { id: userId }, data: { language } });
  await audit(userId, "User", userId, "UPDATE", { language: { from: before?.language ?? null, to: language } });
  return language;
}

/** The screen language for this request: the signed-in user's, else the company default. */
export async function getLang(): Promise<Lang> {
  const [user, settings] = await Promise.all([getSessionUser(), getSettingsMap()]);
  return userLangOf(user ?? {}, settings);
}

export type T = (key: MsgKey, vars?: Vars) => string;

/** For server components and server actions: the language and a translator bound to it. */
export async function getT(): Promise<{ lang: Lang; t: T }> {
  const lang = await getLang();
  return { lang, t: (key, vars) => t(lang, key, vars) };
}
