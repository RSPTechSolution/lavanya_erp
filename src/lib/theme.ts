import { prisma } from "./db";
import { getSetting } from "./settings";
import { audit } from "./audit";

/** The site's looks. "forge" (Forge Night) is the classic one and the default. */
export const THEMES = ["forge", "aurora"] as const;
export type Theme = (typeof THEMES)[number];

/** Any value that is not a known theme reads as the classic one. */
export function toTheme(v: unknown): Theme {
  return THEMES.find((t) => t === v) ?? "forge";
}

export async function getTheme(): Promise<Theme> {
  return toTheme(await getSetting("ui.theme"));
}

/** Stores the theme for the whole site and records who changed it. Returns what is now in use. */
export async function setTheme(userId: number, value: string): Promise<Theme> {
  const to = toTheme(value);
  const from = await getTheme();
  if (from !== to) {
    await prisma.setting.upsert({ where: { key: "ui.theme" }, create: { key: "ui.theme", value: to }, update: { value: to } });
    await audit(userId, "Setting", 0, "UPDATE", { "ui.theme": { from, to } });
  }
  return to;
}
