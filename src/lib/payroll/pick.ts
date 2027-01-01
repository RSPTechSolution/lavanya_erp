/** The slips to print: all of them, or only those of the people in `ids` ("1,2,3", from the run page's bulk bar). */
export function pickSlips<T extends { employeeId: number }>(rows: T[], ids: string | null): T[] {
  const want = new Set((ids ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0));
  return want.size ? rows.filter((r) => want.has(r.employeeId)) : rows;
}
