import { prisma } from "@/lib/db";
import { TERM_WORDS, termKey, type TermKind } from "./display";

/** One line of the Settings list. `en` is the English as employees write it; empty boxes show English. */
export type TermRow = { kind: TermKind; en: string; hi: string; pa: string };

const KINDS: TermKind[] = ["department", "designation"];

/**
 * Every department and designation in use (Admin's and HR's employees), plus words saved earlier.
 * A box shows the saved word, else the built-in one, else nothing.
 */
export async function termRows(): Promise<TermRow[]> {
  const select = { department: true, designation: true } as const;
  const [admin, hr, saved] = await Promise.all([
    prisma.employee.findMany({ select }),
    prisma.hrEmployee.findMany({ select }),
    prisma.term.findMany(),
  ]);
  const english = new Map<string, string>(); // `${kind}:${key}` → first spelling seen
  for (const e of [...admin, ...hr])
    for (const kind of KINDS) {
      const v = e[kind]?.trim();
      if (v && !english.has(`${kind}:${termKey(v)}`)) english.set(`${kind}:${termKey(v)}`, v);
    }
  const stored = new Map(saved.map((s) => [`${s.kind}:${termKey(s.en)}`, s]));
  for (const s of saved) if (!english.has(`${s.kind}:${termKey(s.en)}`)) english.set(`${s.kind}:${termKey(s.en)}`, s.en);

  const rows = [...english].map(([k, en]): TermRow => {
    const kind = k.slice(0, k.indexOf(":")) as TermKind;
    const s = stored.get(k);
    const w = TERM_WORDS[termKey(en)];
    return { kind, en, hi: s ? s.hi ?? "" : w?.hi ?? "", pa: s ? s.pa ?? "" : w?.pa ?? "" };
  });
  return rows.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.en.localeCompare(b.en));
}

/** Saves the boxes. A row is matched on its kind and its English in lower case; an empty box is stored as nothing. */
export async function saveTerms(rows: TermRow[]): Promise<void> {
  const clean = (s: string) => s.trim() || null;
  await prisma.$transaction(
    rows
      .filter((r) => KINDS.includes(r.kind) && r.en.trim())
      .map((r) => {
        const where = { kind_en: { kind: r.kind, en: termKey(r.en) } };
        const data = { hi: clean(r.hi), pa: clean(r.pa) };
        return prisma.term.upsert({ where, create: { kind: r.kind, en: termKey(r.en), ...data }, update: data });
      }),
  );
}
