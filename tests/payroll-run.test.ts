import { describe, it, expect, beforeAll } from "vitest";
// An employee with no punches in 2030 is paid only the Sundays, so the EMI is kept small enough for that pay to cover.
import { prisma } from "@/lib/db";
import { createOrRefreshRun, finalizeRun, reopenRun, lockRun, payslipsForUser } from "@/lib/payroll/run";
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
