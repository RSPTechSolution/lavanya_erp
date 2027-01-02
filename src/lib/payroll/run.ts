import { prisma } from "@/lib/db";
import { employeeScope, getEmployeeForUser } from "@/lib/access";
import { getSettingsMap } from "@/lib/settings";
import { audit } from "@/lib/audit";
import { emiDue } from "@/lib/loans";
import { ForbiddenError, type SessionUser } from "@/lib/session";
import { monthDates, summarizeMonth } from "@/lib/attendance/summary";
import { calcPayslip, capRecovery, ratesFromSettings } from "./calc";
import { assertMonthOpen, MonthLockedError } from "./lock";
import { monthName } from "@/lib/format";
import { newestSalaryFirst } from "@/lib/payroll/salary";

import { sortByCode } from "@/lib/empCode";
type U = Pick<SessionUser, "id" | "role">;
export const ym = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

export class RunStateError extends Error {}

/**
 * Build (or rebuild) the DRAFT run for a month: one payslip per employee employed in the month with a salary in force.
 * Company-wide on purpose: HR and admin share the same run; what each sees is filtered by payslipsForUser.
 */
export async function createOrRefreshRun(year: number, month: number, user: U) {
  await assertMonthOpen(year, month);
  const existing = await prisma.payrollRun.findUnique({ where: { year_month: { year, month } } });
  if (existing && existing.status !== "DRAFT") throw new RunStateError("This month is already finalized. Reopen it to recalculate.");
  const dates = monthDates(year, month);
  const monthStart = new Date(`${dates[0]}T00:00:00`);
  const monthEnd = new Date(`${dates[dates.length - 1]}T23:59:59`);
  const settings = await getSettingsMap();
  const rates = ratesFromSettings(settings);
  const weeklyOff = Number(settings["attendance.weeklyOff"] ?? 0);
  const holidays = new Set((await prisma.holiday.findMany({ where: { date: { gte: dates[0], lte: dates[dates.length - 1] } } })).map((h) => h.date));
  const employees = await prisma.employee.findMany({
    where: {
      OR: [{ doj: null }, { doj: { lte: monthEnd } }],
      AND: [{ OR: [{ active: true }, { dol: { gte: monthStart } }] }],
    },
    include: {
      salaries: { where: { effectiveFrom: { lte: monthEnd } }, orderBy: newestSalaryFirst, take: 1 },
      loans: { where: { status: "OPEN" }, include: { skips: true } },
      days: { where: { date: { gte: dates[0], lte: dates[dates.length - 1] } } },
    },
    orderBy: { empCode: "asc" },
  }).then((r) => sortByCode(r));
  const run = existing ?? (await prisma.payrollRun.create({ data: { year, month, createdBy: user.id } }));
  const keptOther = new Map((await prisma.payslip.findMany({ where: { runId: run.id } })).map((p) => [p.employeeId, p.otherDeduction]));
  const skipped: { id: number; name: string; empCode: string }[] = [];
  const key = ym(year, month);
  await prisma.$transaction(async (tx) => {
    await tx.payslip.deleteMany({ where: { runId: run.id } });
    for (const e of employees) {
      const sal = e.salaries[0];
      if (!sal) {
        skipped.push({ id: e.id, name: e.name, empCode: e.empCode });
        continue;
      }
      const sum = summarizeMonth({ year, month, days: e.days, holidays, weeklyOff, doj: e.doj, dol: e.dol });
      const loanDed = e.loans.filter((l) => l.type === "LOAN").reduce((t, l) => t + emiDue(l, key), 0);
      const advDed = e.loans.filter((l) => l.type === "ADVANCE").reduce((t, l) => t + emiDue(l, key), 0);
      const c = calcPayslip(sal, sum, { pfApplicable: e.pfEsiCovered && e.pfApplicable, esiApplicable: e.pfEsiCovered && e.esiApplicable }, rates, loanDed, advDed, keptOther.get(e.id) ?? 0);
      const { warnings, ...money } = c;
      if (sum.missedPunch > 0) warnings.push(`MISSED_PUNCH:${sum.missedPunch}`);
      await tx.payslip.create({ data: { runId: run.id, employeeId: e.id, ...money, warnings: warnings.join(",") } });
    }
  }, { timeout: 60_000 });
  await audit(user.id, "PayrollRun", run.id, "UPDATE", { recalculated: key, employees: employees.length - skipped.length });
  return { ...run, skipped };
}

export async function setOtherDeduction(runId: number, employeeId: number, amount: number, user: U) {
  const run = await prisma.payrollRun.findUniqueOrThrow({ where: { id: runId } });
  if (run.status !== "DRAFT") throw new RunStateError("Only a draft can be edited.");
  await getEmployeeForUser(user, employeeId);
  const p = await prisma.payslip.findUniqueOrThrow({ where: { runId_employeeId: { runId, employeeId } }, include: { employee: { include: { loans: { where: { status: "OPEN" }, include: { skips: true } } } } } });
  const key = ym(run.year, run.month);
  const due = (t: "LOAN" | "ADVANCE") => p.employee.loans.filter((l) => l.type === t).reduce((s, l) => s + emiDue(l, key), 0);
  const rec = capRecovery(p.gross - p.pfEmployee - p.esiEmployee - p.lwfEmployee - amount, due("LOAN"), due("ADVANCE"));
  const totalDeductions = p.pfEmployee + p.esiEmployee + p.lwfEmployee + rec.loan + rec.advance + amount;
  await prisma.payslip.update({ where: { id: p.id }, data: { otherDeduction: amount, loanDeduction: rec.loan, advanceDeduction: rec.advance, totalDeductions, netPay: Math.max(0, p.gross - totalDeductions) } });
  await audit(user.id, "Payslip", p.id, "UPDATE", { otherDeduction: { from: p.otherDeduction, to: amount } });
}

/** DRAFT → FINAL. Recovers loan EMIs exactly as the draft deducted them; refuses if loans changed since. */
export async function finalizeRun(runId: number, user: U) {
  const run = await prisma.payrollRun.findUniqueOrThrow({ where: { id: runId } });
  if (run.status !== "DRAFT") throw new RunStateError("Only a draft can be finalized.");
  const key = ym(run.year, run.month);
  const slips = await prisma.payslip.findMany({ where: { runId }, include: { employee: { include: { loans: { where: { status: "OPEN" }, include: { skips: true } } } } } });
  await prisma.$transaction(async (tx) => {
    for (const p of slips) {
      const due = p.employee.loans.map((l) => ({ l, amt: emiDue(l, key) })).filter((x) => x.amt > 0);
      const dueOf = (t: string) => due.filter((x) => x.l.type === t).reduce((s, x) => s + x.amt, 0);
      const want = capRecovery(p.gross - p.pfEmployee - p.esiEmployee - p.lwfEmployee - p.otherDeduction, dueOf("LOAN"), dueOf("ADVANCE"));
      if (want.loan !== p.loanDeduction || want.advance !== p.advanceDeduction) {
        throw new RunStateError(`Loans for employee ${p.employee.empCode} changed after this draft was calculated. Recalculate the draft, check it, then finalize.`);
      }
      // Recover what the slip actually deducted, oldest loan first.
      const left: Record<string, number> = { LOAN: p.loanDeduction, ADVANCE: p.advanceDeduction };
      for (const x of due) {
        x.amt = Math.min(x.amt, left[x.l.type]);
        left[x.l.type] -= x.amt;
      }
      for (const { l, amt } of due.filter((x) => x.amt > 0)) {
        await tx.loanRepayment.create({ data: { loanId: l.id, payrollRunId: runId, amount: amt } });
        const balance = l.balance - amt;
        await tx.loan.update({ where: { id: l.id }, data: { balance, status: balance <= 0 ? "CLOSED" : "OPEN" } });
      }
    }
    await tx.payrollRun.update({ where: { id: runId }, data: { status: "FINAL", finalizedAt: new Date() } });
  });
  await audit(user.id, "PayrollRun", runId, "UPDATE", { status: "FINAL" });
}

/** Give back every EMI the run's finalize recovered, drop those repayments, and set the run back to Draft. */
async function returnToDraft(runId: number): Promise<void> {
  const reps = await prisma.loanRepayment.findMany({ where: { payrollRunId: runId }, include: { loan: { select: { status: true, balance: true } } } });
  await prisma.$transaction(async (tx) => {
    // A loan closed by being paid off (balance 0) opens again; one closed by hand (written off with money still owing) stays closed.
    for (const r of reps) {
      const writtenOff = r.loan.status === "CLOSED" && r.loan.balance > 0;
      await tx.loan.update({ where: { id: r.loanId }, data: { balance: { increment: r.amount }, ...(writtenOff ? {} : { status: "OPEN" }) } });
    }
    await tx.loanRepayment.deleteMany({ where: { payrollRunId: runId } });
    await tx.payrollRun.update({ where: { id: runId }, data: { status: "DRAFT", finalizedAt: null } });
  });
}

/** FINAL → DRAFT, giving back every EMI the finalize recovered. A locked month needs unlockRun instead. */
export async function reopenRun(runId: number, user: U) {
  const run = await prisma.payrollRun.findUniqueOrThrow({ where: { id: runId } });
  if (run.status === "LOCKED") throw new MonthLockedError(run.year, run.month);
  if (run.status !== "FINAL") throw new RunStateError("Only a finalized month can be reopened.");
  await returnToDraft(runId);
  await audit(user.id, "PayrollRun", runId, "UPDATE", { status: "DRAFT", reopened: true });
}

/**
 * LOCKED → DRAFT, admin only and with a written reason, for fixes found after a month was closed
 * (a wrong punch, an EMI the employee asked to skip). EMIs are given back exactly as reopen does;
 * later months keep their own figures.
 */
export async function unlockRun(runId: number, user: U, reason: string) {
  if (user.role !== "ADMIN") throw new ForbiddenError();
  const run = await prisma.payrollRun.findUniqueOrThrow({ where: { id: runId } });
  if (run.status !== "LOCKED") throw new RunStateError("Only a locked month can be unlocked.");
  const why = reason.trim();
  if (why.length < 5) throw new RunStateError("Write why you are unlocking (at least 5 characters).");
  await returnToDraft(runId);
  await audit(user.id, "PayrollRun", runId, "UPDATE", { status: "DRAFT", unlocked: true, reason: why });
}

/** The newest unlock of this run, for the note on its page. */
export async function latestUnlock(runId: number, side: "ADMIN" | "HR" = "ADMIN"): Promise<{ at: Date; by: string; reason: string } | null> {
  const row = await prisma.auditLog.findFirst({
    where: { entity: side === "HR" ? "HrPayrollRun" : "PayrollRun", entityId: runId, changes: { contains: '"unlocked":true' } },
    orderBy: { id: "desc" },
    include: { user: { select: { name: true } } },
  });
  if (!row) return null;
  const c = JSON.parse(row.changes) as { reason?: string };
  return { at: row.createdAt, by: row.user?.name ?? "Someone", reason: c.reason ?? "" };
}

/** Months after this one whose run on this side is already Final or Locked, oldest first ("March 2032"). */
export async function laterClosedMonths(year: number, month: number, side: "ADMIN" | "HR" = "ADMIN"): Promise<string[]> {
  const where = { status: { in: ["FINAL" as const, "LOCKED" as const] }, OR: [{ year: { gt: year } }, { year, month: { gt: month } }] };
  const orderBy = [{ year: "asc" as const }, { month: "asc" as const }];
  const runs = side === "HR" ? await prisma.hrPayrollRun.findMany({ where, orderBy }) : await prisma.payrollRun.findMany({ where, orderBy });
  return runs.map((r) => monthName(r.year, r.month));
}

export async function lockRun(runId: number, user: U) {
  if (user.role !== "ADMIN") throw new ForbiddenError();
  const run = await prisma.payrollRun.findUniqueOrThrow({ where: { id: runId } });
  if (run.status !== "FINAL") throw new RunStateError("Finalize the month before locking it.");
  await prisma.payrollRun.update({ where: { id: runId }, data: { status: "LOCKED" } });
  await audit(user.id, "PayrollRun", runId, "UPDATE", { status: "LOCKED" });
}

export async function payslipsForUser(user: Pick<SessionUser, "role">, runId: number) {
  return prisma.payslip.findMany({ where: { runId, employee: employeeScope(user) }, include: { employee: true }, orderBy: { employee: { empCode: "asc" } } }).then((r) => sortByCode(r, (x) => x.employee.empCode));
}
