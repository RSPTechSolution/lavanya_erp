import { prisma } from "@/lib/db";
import { getHrEmployeeForUser } from "@/lib/access";
import { getSettingsMap } from "@/lib/settings";
import { audit } from "@/lib/audit";
import { emiDue } from "@/lib/loans";
import { ForbiddenError, type SessionUser } from "@/lib/session";
import { monthDates, summarizeMonth } from "@/lib/attendance/summary";
import { calcPayslip, capRecovery, ratesFromSettings } from "@/lib/payroll/calc";
import { assertMonthOpen, MonthLockedError } from "@/lib/payroll/lock";
import { RunStateError, ym } from "@/lib/payroll/run";
import { getHrAttendanceDays } from "./attendance";
import { newestSalaryFirst } from "@/lib/payroll/salary";
import { sortByCode } from "@/lib/empCode";

type U = Pick<SessionUser, "id" | "role">;

/**
 * Build (or rebuild) the DRAFT HR payroll run for a month using HrEmployee, HrSalaryStructure,
 * merged HR attendance, and HrLoan. Completely isolated from Admin's PayrollRun.
 */
export async function createOrRefreshHrRun(year: number, month: number, user: U) {
  await assertMonthOpen(year, month, "HR");
  const existing = await prisma.hrPayrollRun.findUnique({ where: { year_month: { year, month } } });
  if (existing && existing.status !== "DRAFT") {
    throw new RunStateError("This month is already finalized. Reopen it to recalculate.");
  }
  const dates = monthDates(year, month);
  const monthStart = new Date(`${dates[0]}T00:00:00`);
  const monthEnd = new Date(`${dates[dates.length - 1]}T23:59:59`);
  const settings = await getSettingsMap();
  const rates = ratesFromSettings(settings);
  const weeklyOff = Number(settings["attendance.weeklyOff"] ?? 0);
  const holidays = new Set(
    (await prisma.holiday.findMany({ where: { date: { gte: dates[0], lte: dates[dates.length - 1] } } })).map((h) => h.date),
  );

  const employees = await prisma.hrEmployee.findMany({
    where: {
      OR: [{ doj: null }, { doj: { lte: monthEnd } }],
      AND: [{ OR: [{ active: true }, { dol: { gte: monthStart } }] }],
    },
    include: {
      salaries: { where: { effectiveFrom: { lte: monthEnd } }, orderBy: newestSalaryFirst, take: 1 },
      loans: { where: { status: "OPEN" }, include: { skips: true } },
    },
    orderBy: { empCode: "asc" },
  }).then((r) => sortByCode(r));

  const allDays = await getHrAttendanceDays(
    employees.map((e) => ({ id: e.id, sourceEmployeeId: e.sourceEmployeeId })),
    { from: dates[0], to: dates[dates.length - 1] },
  );
  const daysByEmp = new Map<number, typeof allDays>();
  for (const d of allDays) {
    const arr = daysByEmp.get(d.hrEmployeeId) ?? [];
    arr.push(d);
    daysByEmp.set(d.hrEmployeeId, arr);
  }

  const run = existing ?? (await prisma.hrPayrollRun.create({ data: { year, month, createdBy: user.id } }));
  const keptOther = new Map((await prisma.hrPayslip.findMany({ where: { runId: run.id } })).map((p) => [p.hrEmployeeId, p.otherDeduction]));
  const skipped: { id: number; name: string; empCode: string }[] = [];
  const key = ym(year, month);

  await prisma.$transaction(
    async (tx) => {
      await tx.hrPayslip.deleteMany({ where: { runId: run.id } });
      for (const e of employees) {
        const sal = e.salaries[0];
        if (!sal) {
          skipped.push({ id: e.id, name: e.name, empCode: e.empCode });
          continue;
        }
        const sum = summarizeMonth({
          year,
          month,
          days: daysByEmp.get(e.id) ?? [],
          holidays,
          weeklyOff,
          doj: e.doj,
          dol: e.dol,
        });
        const loanDed = e.loans.filter((l) => l.type === "LOAN").reduce((t, l) => t + emiDue(l, key), 0);
        const advDed = e.loans.filter((l) => l.type === "ADVANCE").reduce((t, l) => t + emiDue(l, key), 0);
        const c = calcPayslip(
          sal,
          sum,
          { pfApplicable: e.pfEsiCovered && e.pfApplicable, esiApplicable: e.pfEsiCovered && e.esiApplicable },
          rates,
          loanDed,
          advDed,
          keptOther.get(e.id) ?? 0,
        );
        const { warnings, ...money } = c;
        if (sum.missedPunch > 0) warnings.push(`MISSED_PUNCH:${sum.missedPunch}`);
        await tx.hrPayslip.create({
          data: { runId: run.id, hrEmployeeId: e.id, ...money, warnings: warnings.join(",") },
        });
      }
    },
    { timeout: 60_000 },
  );

  await audit(user.id, "HrPayrollRun", run.id, "UPDATE", { recalculated: key, employees: employees.length - skipped.length });
  return { ...run, skipped };
}

export async function setHrOtherDeduction(runId: number, hrEmployeeId: number, amount: number, user: U) {
  const run = await prisma.hrPayrollRun.findUniqueOrThrow({ where: { id: runId } });
  if (run.status !== "DRAFT") throw new RunStateError("Only a draft can be edited.");
  await getHrEmployeeForUser(user, hrEmployeeId);
  const p = await prisma.hrPayslip.findUniqueOrThrow({
    where: { runId_hrEmployeeId: { runId, hrEmployeeId } },
    include: { hrEmployee: { include: { loans: { where: { status: "OPEN" }, include: { skips: true } } } } },
  });
  const key = ym(run.year, run.month);
  const due = (t: "LOAN" | "ADVANCE") => p.hrEmployee.loans.filter((l) => l.type === t).reduce((s, l) => s + emiDue(l, key), 0);
  const rec = capRecovery(p.gross - p.pfEmployee - p.esiEmployee - p.lwfEmployee - amount, due("LOAN"), due("ADVANCE"));
  const totalDeductions = p.pfEmployee + p.esiEmployee + p.lwfEmployee + rec.loan + rec.advance + amount;
  await prisma.hrPayslip.update({
    where: { id: p.id },
    data: {
      otherDeduction: amount,
      loanDeduction: rec.loan,
      advanceDeduction: rec.advance,
      totalDeductions,
      netPay: Math.max(0, p.gross - totalDeductions),
    },
  });
  await audit(user.id, "HrPayslip", p.id, "UPDATE", { otherDeduction: { from: p.otherDeduction, to: amount } });
}

export async function finalizeHrRun(runId: number, user: U) {
  const run = await prisma.hrPayrollRun.findUniqueOrThrow({ where: { id: runId } });
  if (run.status !== "DRAFT") throw new RunStateError("Only a draft can be finalized.");
  const key = ym(run.year, run.month);
  const slips = await prisma.hrPayslip.findMany({
    where: { runId },
    include: { hrEmployee: { include: { loans: { where: { status: "OPEN" }, include: { skips: true } } } } },
  });
  await prisma.$transaction(async (tx) => {
    for (const p of slips) {
      const due = p.hrEmployee.loans.map((l) => ({ l, amt: emiDue(l, key) })).filter((x) => x.amt > 0);
      const dueOf = (t: string) => due.filter((x) => x.l.type === t).reduce((s, x) => s + x.amt, 0);
      const want = capRecovery(p.gross - p.pfEmployee - p.esiEmployee - p.lwfEmployee - p.otherDeduction, dueOf("LOAN"), dueOf("ADVANCE"));
      if (want.loan !== p.loanDeduction || want.advance !== p.advanceDeduction) {
        throw new RunStateError(
          `Loans for employee ${p.hrEmployee.empCode} changed after this draft was calculated. Recalculate the draft, check it, then finalize.`,
        );
      }
      const left: Record<string, number> = { LOAN: p.loanDeduction, ADVANCE: p.advanceDeduction };
      for (const x of due) {
        x.amt = Math.min(x.amt, left[x.l.type]);
        left[x.l.type] -= x.amt;
      }
      for (const { l, amt } of due.filter((x) => x.amt > 0)) {
        await tx.hrLoanRepayment.create({ data: { loanId: l.id, hrPayrollRunId: runId, amount: amt } });
        const balance = l.balance - amt;
        await tx.hrLoan.update({ where: { id: l.id }, data: { balance, status: balance <= 0 ? "CLOSED" : "OPEN" } });
      }
    }
    await tx.hrPayrollRun.update({ where: { id: runId }, data: { status: "FINAL", finalizedAt: new Date() } });
  });
  await audit(user.id, "HrPayrollRun", runId, "UPDATE", { status: "FINAL" });
}

/** Give back every EMI the run's finalize recovered, drop those repayments, and set the run back to Draft. */
async function returnToDraft(runId: number): Promise<void> {
  const reps = await prisma.hrLoanRepayment.findMany({ where: { hrPayrollRunId: runId }, include: { loan: { select: { status: true, balance: true } } } });
  await prisma.$transaction(async (tx) => {
    // A loan closed by being paid off (balance 0) opens again; one written off with money still owing stays closed.
    for (const r of reps) {
      const writtenOff = r.loan.status === "CLOSED" && r.loan.balance > 0;
      await tx.hrLoan.update({ where: { id: r.loanId }, data: { balance: { increment: r.amount }, ...(writtenOff ? {} : { status: "OPEN" }) } });
    }
    await tx.hrLoanRepayment.deleteMany({ where: { hrPayrollRunId: runId } });
    await tx.hrPayrollRun.update({ where: { id: runId }, data: { status: "DRAFT", finalizedAt: null } });
  });
}

/** FINAL → LOCKED on HR's own payroll. The admin's payroll for the month is not touched. */
export async function lockHrRun(runId: number, user: U) {
  if (user.role !== "HR") throw new ForbiddenError("Only HR can lock HR's payroll.");
  const run = await prisma.hrPayrollRun.findUniqueOrThrow({ where: { id: runId } });
  if (run.status !== "FINAL") throw new RunStateError("Finalize the month before locking it.");
  await prisma.hrPayrollRun.update({ where: { id: runId }, data: { status: "LOCKED" } });
  await audit(user.id, "HrPayrollRun", runId, "UPDATE", { status: "LOCKED" });
}

/** LOCKED → DRAFT on HR's own payroll, with a written reason; EMIs are given back as reopen does. */
export async function unlockHrRun(runId: number, user: U, reason: string) {
  if (user.role !== "HR") throw new ForbiddenError("Only HR can unlock HR's payroll.");
  const run = await prisma.hrPayrollRun.findUniqueOrThrow({ where: { id: runId } });
  if (run.status !== "LOCKED") throw new RunStateError("Only a locked month can be unlocked.");
  const why = reason.trim();
  if (why.length < 5) throw new RunStateError("Write why you are unlocking (at least 5 characters).");
  await returnToDraft(runId);
  await audit(user.id, "HrPayrollRun", runId, "UPDATE", { status: "DRAFT", unlocked: true, reason: why });
}

export async function reopenHrRun(runId: number, user: U) {
  const run = await prisma.hrPayrollRun.findUniqueOrThrow({ where: { id: runId } });
  if (run.status === "LOCKED") throw new MonthLockedError(run.year, run.month);
  if (run.status !== "FINAL") throw new RunStateError("Only a finalized month can be reopened.");
  await returnToDraft(runId);
  await audit(user.id, "HrPayrollRun", runId, "UPDATE", { status: "DRAFT", reopened: true });
}

export async function payslipsForHrRun(runId: number) {
  return prisma.hrPayslip.findMany({
    where: { runId },
    include: { hrEmployee: true },
    orderBy: { hrEmployee: { empCode: "asc" } },
  }).then((r) => sortByCode(r, (x) => x.hrEmployee.empCode));
}
