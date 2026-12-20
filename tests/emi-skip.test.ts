import { describe, it, expect, beforeAll } from "vitest";
// Year 2035 is used only here, so no other test file shares these runs.
import { prisma } from "@/lib/db";
import { createOrRefreshRun, finalizeRun, reopenRun, setOtherDeduction } from "@/lib/payroll/run";
import { createOrRefreshHrRun } from "@/lib/hr/payroll";
import { setEmiSkip } from "@/lib/payroll/skip";
import { makeEmployee, ADMIN, HR } from "./helpers";

async function employeeWithSalary() {
  const e = await makeEmployee({ pfEsiCovered: true });
  await prisma.salaryStructure.create({ data: { employeeId: e.id, effectiveFrom: new Date("2020-01-01"), basic: 10000, da: 2000, hra: 3000, conveyance: 0, otherAllowance: 1000 } });
  return e;
}

describe("skipping a loan EMI for a month", () => {
  let empId = 0;
  let loanId = 0;
  let hrEmpId = 0;
  let hrLoanId = 0;
  beforeAll(async () => {
    await prisma.employee.updateMany({ data: { active: false } }); // isolate from other test files' employees
    await prisma.hrEmployee.updateMany({ data: { active: false } });
    const e = await employeeWithSalary();
    empId = e.id;
    loanId = (await prisma.loan.create({ data: { employeeId: e.id, type: "LOAN", amount: 10000, emi: 1000, startMonth: "2035-01", balance: 10000 } })).id;
    const h = await prisma.hrEmployee.create({ data: { empCode: `HS${Date.now()}`, name: "HR Skip Test" } });
    hrEmpId = h.id;
    await prisma.hrSalaryStructure.create({ data: { hrEmployeeId: h.id, effectiveFrom: new Date("2020-01-01"), basic: 10000, da: 2000, hra: 3000, conveyance: 0, otherAllowance: 1000 } });
    hrLoanId = (await prisma.hrLoan.create({ data: { hrEmployeeId: h.id, type: "LOAN", amount: 10000, emi: 1000, startMonth: "2035-01", balance: 10000 } })).id;
  });

  it("skipping an EMI on a draft gives that loan 0 on the slip", async () => {
    const run = await createOrRefreshRun(2035, 1, ADMIN);
    expect((await prisma.payslip.findFirstOrThrow({ where: { runId: run.id, employeeId: empId } })).loanDeduction).toBe(1000);
    await setEmiSkip({ loanId, month: "2035-01", skip: true, reason: "asked to skip" }, ADMIN);
    const slip = await prisma.payslip.findFirstOrThrow({ where: { runId: run.id, employeeId: empId } });
    expect(slip.loanDeduction).toBe(0);
  });

  it("finalizing a month with a skip records no repayment and keeps the balance", async () => {
    const run = await prisma.payrollRun.findUniqueOrThrow({ where: { year_month: { year: 2035, month: 1 } } });
    await finalizeRun(run.id, ADMIN); // must not throw "Loans … changed after this draft"
    expect(await prisma.loanRepayment.count({ where: { loanId } })).toBe(0);
    expect((await prisma.loan.findUniqueOrThrow({ where: { id: loanId } })).balance).toBe(10000);
  });

  it("a skip cannot be added or undone while the month is finalized", async () => {
    await expect(setEmiSkip({ loanId, month: "2035-01", skip: false }, ADMIN)).rejects.toThrow(/Reopen it/);
  });

  it("after reopening, undoing the skip brings the EMI back", async () => {
    const run = await prisma.payrollRun.findUniqueOrThrow({ where: { year_month: { year: 2035, month: 1 } } });
    await reopenRun(run.id, ADMIN);
    await setEmiSkip({ loanId, month: "2035-01", skip: false }, ADMIN);
    const slip = await prisma.payslip.findFirstOrThrow({ where: { runId: run.id, employeeId: empId } });
    expect(slip.loanDeduction).toBe(1000);
    expect(await prisma.loanSkip.count({ where: { loanId } })).toBe(0);
  });

  it("an HR user cannot skip an admin loan", async () => {
    // An HR user's loan id is looked up only among HR loans: an admin loan id with no HR loan behind it is rejected.
    const maxHr = (await prisma.hrLoan.aggregate({ _max: { id: true } }))._max.id ?? 0;
    const adminOnly = await prisma.loan.create({ data: { id: maxHr + 500, employeeId: empId, type: "ADVANCE", amount: 3000, emi: 1000, startMonth: "2035-01", balance: 3000 } });
    await expect(setEmiSkip({ loanId: adminOnly.id, month: "2035-02", skip: true }, HR)).rejects.toThrow();
    expect(await prisma.loanSkip.count({ where: { loanId: adminOnly.id } })).toBe(0);
    await prisma.loan.delete({ where: { id: adminOnly.id } });
  });

  it("a bad month is rejected", async () => {
    await expect(setEmiSkip({ loanId, month: "Jan 2035", skip: true }, ADMIN)).rejects.toThrow();
  });

  it("HR's draft respects a skip on an HR loan", async () => {
    const run = await createOrRefreshHrRun(2035, 3, HR);
    expect((await prisma.hrPayslip.findFirstOrThrow({ where: { runId: run.id, hrEmployeeId: hrEmpId } })).loanDeduction).toBe(1000);
    await setEmiSkip({ loanId: hrLoanId, month: "2035-03", skip: true }, HR);
    const slip = await prisma.hrPayslip.findFirstOrThrow({ where: { runId: run.id, hrEmployeeId: hrEmpId } });
    expect(slip.loanDeduction).toBe(0);
  });
  it("setting an Other deduction keeps a skipped EMI at 0", async () => {
    const run = await createOrRefreshRun(2035, 5, ADMIN);
    await setEmiSkip({ loanId, month: "2035-05", skip: true }, ADMIN);
    await setOtherDeduction(run.id, empId, 200, ADMIN);
    const slip = await prisma.payslip.findFirstOrThrow({ where: { runId: run.id, employeeId: empId } });
    expect(slip.loanDeduction).toBe(0);
    expect(slip.otherDeduction).toBe(200);
  });
});
