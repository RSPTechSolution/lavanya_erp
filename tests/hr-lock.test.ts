import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/db";
import { createOrRefreshHrRun, finalizeHrRun, lockHrRun, reopenHrRun, unlockHrRun } from "@/lib/hr/payroll";
import { latestUnlock, laterClosedMonths } from "@/lib/payroll/run";
import { assertMonthOpen, isMonthLocked, MonthLockedError } from "@/lib/payroll/lock";
import { ADMIN, HR } from "./helpers";

// Year 2040 is used only here.
describe("HR locks and unlocks its own payroll", () => {
  let empId = 0;
  let loanId = 0;
  async function close(month: number) {
    const run = await createOrRefreshHrRun(2040, month, HR);
    await finalizeHrRun(run.id, HR);
    await lockHrRun(run.id, HR);
    return run.id;
  }
  const loan = (id: number) => prisma.hrLoan.findUniqueOrThrow({ where: { id } });
  beforeAll(async () => {
    await prisma.hrEmployee.updateMany({ data: { active: false } });
    empId = (await prisma.hrEmployee.create({ data: { empCode: `HL${Date.now()}`, name: "Lock Worker" } })).id;
    await prisma.hrSalaryStructure.create({ data: { hrEmployeeId: empId, effectiveFrom: new Date("2020-01-01"), basic: 12000, da: 0, hra: 4000, conveyance: 0, otherAllowance: 0 } });
    loanId = (await prisma.hrLoan.create({ data: { hrEmployeeId: empId, type: "LOAN", amount: 5000, emi: 500, startMonth: "2040-01", balance: 5000 } })).id;
  });
  afterAll(async () => {
    const ids = (await prisma.hrPayrollRun.findMany({ where: { year: 2040 } })).map((r) => r.id);
    await prisma.hrLoanRepayment.deleteMany({ where: { hrPayrollRunId: { in: ids } } });
    await prisma.hrPayslip.deleteMany({ where: { runId: { in: ids } } });
    await prisma.hrPayrollRun.deleteMany({ where: { id: { in: ids } } });
    await prisma.hrLoan.deleteMany({ where: { hrEmployeeId: empId } });
    await prisma.hrSalaryStructure.deleteMany({ where: { hrEmployeeId: empId } });
    await prisma.hrEmployee.delete({ where: { id: empId } });
  });

  it("a draft cannot be locked; a locked month cannot be recalculated, reopened or edited", async () => {
    const run = await createOrRefreshHrRun(2040, 1, HR);
    await expect(lockHrRun(run.id, HR)).rejects.toThrow(/Finalize the month/);
    await finalizeHrRun(run.id, HR);
    await lockHrRun(run.id, HR);
    await expect(createOrRefreshHrRun(2040, 1, HR)).rejects.toBeInstanceOf(MonthLockedError);
    await expect(reopenHrRun(run.id, HR)).rejects.toBeInstanceOf(MonthLockedError);
    await expect(assertMonthOpen(2040, 1, "HR")).rejects.toBeInstanceOf(MonthLockedError);
    expect(await isMonthLocked(2040, 1, "ADMIN")).toBe(false); // the admin's payroll is separate
  });
  it("unlocking needs a reason, gives the EMI back and is recorded", async () => {
    const run = await prisma.hrPayrollRun.findUniqueOrThrow({ where: { year_month: { year: 2040, month: 1 } } });
    expect((await loan(loanId)).balance).toBe(4500);
    await expect(unlockHrRun(run.id, HR, " ok ")).rejects.toThrow(/at least 5/);
    await unlockHrRun(run.id, HR, "wrong out time on 5th");
    expect((await prisma.hrPayrollRun.findUniqueOrThrow({ where: { id: run.id } })).status).toBe("DRAFT");
    expect((await loan(loanId)).balance).toBe(5000);
    expect((await latestUnlock(run.id, "HR"))?.reason).toBe("wrong out time on 5th");
    await expect(unlockHrRun(run.id, HR, "once more")).rejects.toThrow(/Only a locked month/);
  });
  it("names HR's later closed months, not the admin's", async () => {
    await close(3);
    expect(await laterClosedMonths(2040, 1, "HR")).toEqual(["March 2040"]);
    expect(await laterClosedMonths(2040, 1)).toEqual([]);
  });
  it("an admin does not lock or unlock HR's payroll", async () => {
    const run = await prisma.hrPayrollRun.findUniqueOrThrow({ where: { year_month: { year: 2040, month: 3 } } });
    await expect(unlockHrRun(run.id, ADMIN, "not mine at all")).rejects.toThrow();
    await expect(lockHrRun(run.id, ADMIN)).rejects.toThrow();
  });
  it("reopening or unlocking leaves a written-off loan closed", async () => {
    const wo = await prisma.hrLoan.create({ data: { hrEmployeeId: empId, type: "LOAN", amount: 600, emi: 100, startMonth: "2040-05", balance: 600 } });
    const id = await close(5);
    await prisma.hrLoan.update({ where: { id: wo.id }, data: { status: "CLOSED" } });
    await unlockHrRun(id, HR, "fix a punch on the 3rd");
    expect(await loan(wo.id)).toMatchObject({ status: "CLOSED", balance: 600 });
  });
});
