/**
 * EMI to recover in month `ym` ("2026-12"): the EMI, capped at the balance; nothing before the start month,
 * once closed, or in a month the loan's EMI was skipped (the balance then simply runs a month longer).
 */
export function emiDue(
  loan: { emi: number; balance: number; startMonth: string; status: string; skips?: { month: string }[] },
  ym: string,
): number {
  if (loan.status !== "OPEN" || ym < loan.startMonth || loan.balance <= 0) return 0;
  if (loan.skips?.some((s) => s.month === ym)) return 0;
  return Math.min(loan.emi, loan.balance);
}
