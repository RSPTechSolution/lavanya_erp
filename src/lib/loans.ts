/** EMI to recover in month `ym` ("2026-12"): the EMI, capped at the balance; nothing before the start month or once closed. */
export function emiDue(loan: { emi: number; balance: number; startMonth: string; status: string }, ym: string): number {
  if (loan.status !== "OPEN" || ym < loan.startMonth || loan.balance <= 0) return 0;
  return Math.min(loan.emi, loan.balance);
}
