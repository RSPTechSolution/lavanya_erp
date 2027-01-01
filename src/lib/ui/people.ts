/** One employee in the search box: code, the name shown, the English name when another is shown, and a department. */
export type PersonOption = { id: number; code: string; name: string; alt?: string; sub?: string; note?: string };

const low = (s: string | undefined) => (s ?? "").toLocaleLowerCase();
const startsWord = (text: string, w: string) => text.split(/\s+/).some((part) => part.startsWith(w));

/**
 * Every typed word must appear in the code, a name or the department.
 * Best first: the exact code, a code that starts with the text, a name that starts with it,
 * a name with a word that starts with it, then the rest in the order given.
 */
export function findPeople(people: PersonOption[], q: string, limit = 60): PersonOption[] {
  const words = low(q).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return people.slice(0, limit);
  const first = words[0];
  const scored: { p: PersonOption; rank: number; i: number }[] = [];
  people.forEach((p, i) => {
    const code = low(p.code), names = [low(p.name), low(p.alt)];
    const hay = [code, ...names, low(p.sub)].join(" ");
    if (!words.every((w) => hay.includes(w))) return;
    const rank = code === first ? 0
      : code.startsWith(first) ? 1
      : names.some((n) => n.startsWith(first)) ? 2
      : names.some((n) => startsWord(n, first)) ? 3
      : 4;
    scored.push({ p, rank, i });
  });
  return scored.sort((a, b) => a.rank - b.rank || a.i - b.i).slice(0, limit).map((s) => s.p);
}
