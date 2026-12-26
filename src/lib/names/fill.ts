import { prisma } from "@/lib/db";
import { transliterate } from "./transliterate";

export type NameFields = { nameHi: string | null; namePa: string | null; fatherNameHi: string | null; fatherNamePa: string | null };
type English = { name: string; fatherName: string | null };

const filled = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);
const guess = (en: string | null | undefined, lang: "hi" | "pa") => (filled(en) ? transliterate(en!, lang) : null);

/**
 * The four names to store. A value that was given is kept, unless it is the app's own guess for the old English
 * and the English changed: then it follows the new English. An empty one becomes the guess for the new English.
 */
export function nameFieldsFor(prev: English | null, next: English, given: Partial<NameFields>): NameFields {
  const pick = (key: keyof NameFields, en: (p: English) => string | null, lang: "hi" | "pa") => {
    const value = filled(given[key]);
    const fresh = guess(en(next), lang);
    if (!value) return fresh;
    const changed = prev && filled(en(prev)) !== filled(en(next));
    if (changed && value === guess(en(prev!), lang)) return fresh;
    return value;
  };
  return {
    nameHi: pick("nameHi", (p) => p.name, "hi"),
    namePa: pick("namePa", (p) => p.name, "pa"),
    fatherNameHi: pick("fatherNameHi", (p) => p.fatherName, "hi"),
    fatherNamePa: pick("fatherNamePa", (p) => p.fatherName, "pa"),
  };
}

const select = { id: true, name: true, fatherName: true, nameHi: true, namePa: true, fatherNameHi: true, fatherNamePa: true } as const;
const blank = (f: string) => ({ OR: [{ [f]: null }, { [f]: "" }] });

/** Fills only the empty names of one side's employees. Returns how many employees changed. */
export async function fillMissingNames(side: "ADMIN" | "HR"): Promise<number> {
  const where = { OR: ["nameHi", "namePa", "fatherNameHi", "fatherNamePa"].map(blank) };
  const rows = side === "HR" ? await prisma.hrEmployee.findMany({ where, select }) : await prisma.employee.findMany({ where, select });
  let changed = 0;
  for (const r of rows) {
    const next = nameFieldsFor(null, r, r);
    const data: Partial<NameFields> = {};
    for (const k of Object.keys(next) as (keyof NameFields)[]) if (next[k] !== r[k] && !filled(r[k])) data[k] = next[k];
    if (!Object.keys(data).length) continue;
    if (side === "HR") await prisma.hrEmployee.update({ where: { id: r.id }, data });
    else await prisma.employee.update({ where: { id: r.id }, data });
    changed++;
  }
  return changed;
}
