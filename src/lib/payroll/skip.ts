import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import type { SessionUser } from "@/lib/session";
import { createOrRefreshRun, RunStateError } from "./run";
import { createOrRefreshHrRun } from "@/lib/hr/payroll";

type U = Pick<SessionUser, "id" | "role">;

/**
 * Skip (or restore) one loan's EMI for one month. The side comes from the user's role, never from the form:
 * HR works on HR loans and HR runs, the admin on the main ones. Allowed only while that month's run is a draft
 * (or not yet run); a draft is recalculated straight away so the sheet shows the change.
 */
export async function setEmiSkip(input: { loanId: number; month: string; skip: boolean; reason?: string | null }, user: U): Promise<void> {
  const { loanId, month, skip } = input;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new RunStateError("Month must look like 2026-12.");
  const year = Number(month.slice(0, 4));
  const mon = Number(month.slice(5, 7));
  const isHr = user.role === "HR";
  const reason = input.reason?.trim() || null;

  const loan = isHr ? await prisma.hrLoan.findUnique({ where: { id: loanId } }) : await prisma.loan.findUnique({ where: { id: loanId } });
  if (!loan || loan.status !== "OPEN") throw new RunStateError("That loan was not found or is already closed.");

  const run = isHr
    ? await prisma.hrPayrollRun.findUnique({ where: { year_month: { year, month: mon } } })
    : await prisma.payrollRun.findUnique({ where: { year_month: { year, month: mon } } });
  if (run && run.status !== "DRAFT") throw new RunStateError("This month is finalized. Reopen it (or unlock it) before skipping an EMI.");

  const where = { loanId_month: { loanId, month } };
  if (isHr) {
    if (skip) await prisma.hrLoanSkip.upsert({ where, create: { loanId, month, reason, createdBy: user.id }, update: { reason } });
    else await prisma.hrLoanSkip.deleteMany({ where: { loanId, month } });
  } else {
    if (skip) await prisma.loanSkip.upsert({ where, create: { loanId, month, reason, createdBy: user.id }, update: { reason } });
    else await prisma.loanSkip.deleteMany({ where: { loanId, month } });
  }
  await audit(user.id, isHr ? "HrLoanSkip" : "LoanSkip", loanId, skip ? "CREATE" : "DELETE", { month, skip, reason });

  if (run) {
    if (isHr) await createOrRefreshHrRun(year, mon, user);
    else await createOrRefreshRun(year, mon, user);
  }
}
