/** "2026-11-30" + 1 → "2026-12-01". Pure, so pages and the browser can both use it. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Turn typed "HH:MM" in/out times for a day into timestamps. The out goes to the next day only when
 * it is not after the in (a shift across midnight), or, typed alone, when the shift itself crosses midnight
 * and the time is before the shift starts. Empty or malformed times give null.
 */
export function typedPunchTimes(date: string, inT: string, outT: string, shift: { start: string; end: string }): { in: Date | null; out: Date | null } {
  const ok = (v: string) => /^\d{2}:\d{2}$/.test(v);
  const at = (d: string, v: string) => new Date(`${d}T${v}:00`);
  const night = shift.end < shift.start;
  const nextDay = ok(inT) ? outT <= inT : night && outT < shift.start;
  return {
    in: ok(inT) ? at(date, inT) : null,
    out: ok(outT) ? at(nextDay ? addDays(date, 1) : date, outT) : null,
  };
}
