import { describe, it, expect, beforeAll } from "vitest";
// An employee with no punches in 2030 is paid only the Sundays, so the EMI is kept small enough for that pay to cover.
import { prisma } from "@/lib/db";
import { createOrRefreshRun, finalizeRun, reopenRun, lockRun, payslipsForUser, unlockRun, latestUnlock, laterClosedMonths } from "@/lib/payroll/run";
import { MonthLockedError } from "@/lib/payroll/lock";
import { makeEmployee, ADMIN, HR } from "./helpers";

// Each describe uses its own month so tests do not share runs.
async function employeeWithSalary(covered = true) {
  const e = await makeEmployee({ pfEsiCovered: covered });
  await prisma.salaryStructure.create({ data: { employeeId: e.id, effectiveFrom: new Date("2020-01-01"), basic: 10000, da: 2000, hra: 3000, conveyance: 0, otherAllowance: 1000 } });
  return e;
}

describe("payroll runs", () => {
  let empId = 0;
  let loanId = 0;
  beforeAll(async () => {
    await prisma.employee.updateMany({ data: { active: false } }); // isolate from other test files' employees
    const e = await employeeWithSalary();
    empId = e.id;
    loanId = (await prisma.loan.create({ data: { employeeId: e.id, type: "LOAN", amount: 10000, emi: 1000, startMonth: "2030-01", balance: 10000 } })).id;
  });

  it("refreshing a draft twice keeps one payslip per employee and leaves loans alone", async () => {
    const run = await createOrRefreshRun(2030, 1, ADMIN);
    await createOrRefreshRun(2030, 1, ADMIN);
    const slips = await prisma.payslip.findMany({ where: { runId: run.id, employeeId: empId } });
    expect(slips).toHaveLength(1);
    expect(slips[0].loanDeduction).toBe(1000);
    expect((await prisma.loan.findUniqueOrThrow({ where: { id: loanId } })).balance).toBe(10000);
  });

  it("finalizing deducts the EMI once; reopening gives it back", async () => {
    const run = await prisma.payrollRun.findUniqueOrThrow({ where: { year_month: { year: 2030, month: 1 } } });
    await finalizeRun(run.id, ADMIN);
    expect((await prisma.loan.findUniqueOrThrow({ where: { id: loanId } })).balance).toBe(9000);
    await reopenRun(run.id, ADMIN);
    expect((await prisma.loan.findUniqueOrThrow({ where: { id: loanId } })).balance).toBe(10000);
    expect((await prisma.payrollRun.findUniqueOrThrow({ where: { id: run.id } })).status).toBe("DRAFT");
  });

  it("a locked month cannot be recalculated or reopened", async () => {
    const run = await prisma.payrollRun.findUniqueOrThrow({ where: { year_month: { year: 2030, month: 1 } } });
    await finalizeRun(run.id, ADMIN);
    await lockRun(run.id, ADMIN);
    await expect(createOrRefreshRun(2030, 1, ADMIN)).rejects.toBeInstanceOf(MonthLockedError);
    await expect(reopenRun(run.id, ADMIN)).rejects.toThrow();
  });

  it("only an admin can lock", async () => {
    const run = await createOrRefreshRun(2030, 2, ADMIN);
    await finalizeRun(run.id, ADMIN);
    await expect(lockRun(run.id, HR)).rejects.toThrow("Only an admin");
  });

  it("HR sees only covered employees' payslips", async () => {
    const hidden = await employeeWithSalary(false);
    const run = await createOrRefreshRun(2030, 3, ADMIN);
    const forHr = await payslipsForUser(HR, run.id);
    const forAdmin = await payslipsForUser(ADMIN, run.id);
    expect(forHr.some((p) => p.employeeId === hidden.id)).toBe(false);
    expect(forAdmin.some((p) => p.employeeId === hidden.id)).toBe(true);
  });

  it("skips employees without a salary and reports them", async () => {
    const noSal = await makeEmployee();
    const run = await createOrRefreshRun(2030, 4, ADMIN);
    expect(run.skipped.map((s) => s.id)).toContain(noSal.id);
  });
});

describe("unlock", () => {
  // Year 2034 is used only here.
  let empId = 0;
  let loanId = 0;
  let runId = 0;
  async function closeMonth(month: number) {
    const run = await createOrRefreshRun(2034, month, ADMIN);
    await finalizeRun(run.id, ADMIN);
    await lockRun(run.id, ADMIN);
    return run.id;
  }
  beforeAll(async () => {
    await prisma.employee.updateMany({ data: { active: false } });
    empId = (await employeeWithSalary()).id;
    loanId = (await prisma.loan.create({ data: { employeeId: empId, type: "LOAN", amount: 10000, emi: 1000, startMonth: "2034-01", balance: 10000 } })).id;
    runId = await closeMonth(1);
  });

  it("unlock needs a reason", async () => {
    await expect(unlockRun(runId, ADMIN, "  ok ")).rejects.toThrow(/at least 5/);
  });

  it("HR cannot unlock", async () => {
    await expect(unlockRun(runId, HR, "wrong punch")).rejects.toThrow(/Only an admin/);
  });

  it("unlocking returns the month to draft and gives the EMI back", async () => {
    expect((await prisma.loan.findUniqueOrThrow({ where: { id: loanId } })).balance).toBe(9000);
    await unlockRun(runId, ADMIN, "employee asked to skip EMI");
    const run = await prisma.payrollRun.findUniqueOrThrow({ where: { id: runId } });
    expect(run.status).toBe("DRAFT");
    expect(run.finalizedAt).toBeNull();
    expect((await prisma.loan.findUniqueOrThrow({ where: { id: loanId } })).balance).toBe(10000);
    expect(await prisma.loanRepayment.count({ where: { payrollRunId: runId } })).toBe(0);
    const u = await latestUnlock(runId);
    expect(u?.reason).toBe("employee asked to skip EMI");
    expect(u?.by).toBeTruthy();
  });

  it("only a locked month can be unlocked", async () => {
    await expect(unlockRun(runId, ADMIN, "again please")).rejects.toThrow(/Only a locked month/);
  });

  it("unlocking an earlier month leaves a later finalized month's repayment alone", async () => {
    await createOrRefreshRun(2034, 1, ADMIN); // January is a draft again: close it so the loan sequence is Jan, Feb, Mar
    const jan = await prisma.payrollRun.findUniqueOrThrow({ where: { year_month: { year: 2034, month: 1 } } });
    await finalizeRun(jan.id, ADMIN);
    await lockRun(jan.id, ADMIN);
    const feb = await closeMonth(2);
    const mar = await closeMonth(3);
    expect((await prisma.loan.findUniqueOrThrow({ where: { id: loanId } })).balance).toBe(7000);
    expect(await laterClosedMonths(2034, 2)).toEqual(["March 2034"]);
    await unlockRun(feb, ADMIN, "wrong in time on 10th");
    expect((await prisma.loan.findUniqueOrThrow({ where: { id: loanId } })).balance).toBe(8000);
    expect(await prisma.loanRepayment.count({ where: { payrollRunId: mar } })).toBe(1);
    expect(await prisma.loanRepayment.count({ where: { payrollRunId: jan.id } })).toBe(1);
  });

  it("no later closed months for the newest month", async () => {
    expect(await laterClosedMonths(2034, 3)).toEqual([]);
  });
  it("unlocking does not reopen a loan that was written off later", async () => {
    const e = await employeeWithSalary();
    const wo = await prisma.loan.create({ data: { employeeId: e.id, type: "LOAN", amount: 6000, emi: 1000, startMonth: "2034-04", balance: 6000 } });
    const apr = await closeMonth(4);
    expect((await prisma.loan.findUniqueOrThrow({ where: { id: wo.id } })).balance).toBe(5000);
    await prisma.loan.update({ where: { id: wo.id }, data: { status: "CLOSED" } }); // written off, as the Loans page "Close" does
    await unlockRun(apr, ADMIN, "fix a punch on the 3rd");
    const after = await prisma.loan.findUniqueOrThrow({ where: { id: wo.id } });
    expect(after.status).toBe("CLOSED");
  });

  it("unlocking reopens a loan that was closed because it was paid off", async () => {
    const e = await employeeWithSalary();
    const paid = await prisma.loan.create({ data: { employeeId: e.id, type: "ADVANCE", amount: 1000, emi: 1000, startMonth: "2034-05", balance: 1000 } });
    const may = await closeMonth(5);
    expect((await prisma.loan.findUniqueOrThrow({ where: { id: paid.id } })).status).toBe("CLOSED");
    await unlockRun(may, ADMIN, "fix a punch on the 9th");
    const after = await prisma.loan.findUniqueOrThrow({ where: { id: paid.id } });
    expect(after.status).toBe("OPEN");
    expect(after.balance).toBe(1000);
  });
});
