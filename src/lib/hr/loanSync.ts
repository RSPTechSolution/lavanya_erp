import type { HrLoan, Prisma } from "@prisma/client";

export type LoanSync = {
  loansAdded: number;
  loansClosed: number;
  /** Codes of workers who have a different open loan of the same kind at HR: nothing was added, HR decides. */
  loansToCheck: string[];
};

/**
 * Bring the admin's loans and advances to the workers HR generated. One way only: the admin's loans are never
 * changed. Each side takes its own EMIs, so once HR has a loan its balance is HR's own and is left alone.
 */
export async function syncHrLoans(tx: Prisma.TransactionClient): Promise<LoanSync> {
  const people = await tx.hrEmployee.findMany({ where: { sourceEmployeeId: { not: null } }, orderBy: { empCode: "asc" }, include: { loans: { orderBy: { id: "asc" } } } });
  const adminLoans = await tx.loan.findMany({ where: { employeeId: { in: people.map((p) => p.sourceEmployeeId!) } }, orderBy: { id: "asc" } });
  let loansAdded = 0;
  let loansClosed = 0;
  const loansToCheck: string[] = [];

  for (const p of people) {
    const mine = adminLoans.filter((l) => l.employeeId === p.sourceEmployeeId);
    const bySource = new Map(p.loans.filter((h) => h.sourceLoanId != null).map((h) => [h.sourceLoanId!, h]));
    const unlinked = p.loans.filter((h) => h.sourceLoanId == null);
    const adopt = async (adminId: number, same: (h: HrLoan) => boolean) => {
      const i = unlinked.findIndex(same);
      if (i < 0) return;
      const [h] = unlinked.splice(i, 1);
      await tx.hrLoan.update({ where: { id: h.id }, data: { sourceLoanId: adminId } });
      bySource.set(adminId, h);
    };

    // Copies made before loans were tracked look exactly like the admin's loan.
    for (const l of mine) if (!bySource.has(l.id)) await adopt(l.id, (h) => h.type === l.type && h.amount === l.amount && h.emi === l.emi && h.startMonth === l.startMonth);
    // Loans HR typed in by hand: the same kind, for the whole amount or for what is still owed.
    for (const l of mine) if (!bySource.has(l.id) && l.status === "OPEN") await adopt(l.id, (h) => h.status === "OPEN" && h.type === l.type && (h.amount === l.amount || h.amount === l.balance));

    for (const l of mine) {
      const h = bySource.get(l.id);
      if (h) {
        // Closed with money still owed means the admin wrote it off.
        if (l.status === "CLOSED" && l.balance > 0 && h.status === "OPEN") {
          await tx.hrLoan.update({ where: { id: h.id }, data: { status: "CLOSED" } });
          loansClosed++;
        }
      } else if (l.status === "OPEN") {
        if (unlinked.some((x) => x.status === "OPEN" && x.type === l.type)) {
          if (!loansToCheck.includes(p.empCode)) loansToCheck.push(p.empCode);
          continue;
        }
        await tx.hrLoan.create({ data: { hrEmployeeId: p.id, sourceLoanId: l.id, type: l.type, amount: l.amount, emi: l.emi, startMonth: l.startMonth, balance: l.balance, remarks: l.remarks } });
        loansAdded++;
      }
    }
  }
  return { loansAdded, loansClosed, loansToCheck };
}
