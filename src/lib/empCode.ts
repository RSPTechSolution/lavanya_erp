/**
 * Employee codes in the order people expect: the number inside counts as a number, so LI09, LI10, LI11,
 * LI102 (a plain text sort would give LI09, LI10, LI102, LI11). The same order on every page.
 */
const numeric = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

export function compareEmpCode(a: string, b: string): number {
  // LI01 and LI1 count as the same number; a plain compare after that keeps their order fixed.
  return numeric.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}

/** A sorted copy of rows, by empCode or by the code the getter finds. */
export function sortByCode<T>(rows: T[], code: (row: T) => string = (r) => (r as { empCode: string }).empCode): T[] {
  return [...rows].sort((x, y) => compareEmpCode(code(x), code(y)));
}
