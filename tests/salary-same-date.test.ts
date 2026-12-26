import { describe, it, expect, afterAll } from "vitest";
// A salary saved twice for the same date: the later save is the one in force, everywhere.
import { prisma } from "@/lib/db";
import { createOrRefreshRun } from "@/lib/payroll/run";
import { createOrRefreshHrRun } from "@/lib/hr/payroll";
import { saveSalary, deleteSalary } from "@/lib/payroll/salary";
import { makeEmployee, ADMIN, HR } from "./helpers";

const from = new Date("2037-01-01");
const slipFigures = { daysInMonth: 0, paidDays: 0, ncpDays: 0, basic: 0, da: 0, hra: 0, conveyance: 0, otherAllowance: 0, otPay: 0, gross: 0, pfWage: 0, esiWage: 0, pfEmployee: 0, eps: 0, pfEmployerEpf: 0, esiEmployee: 0, esiEmployer: 0, lwfEmployee: 0, lwfEmployer: 0, loanDeduction: 0, advanceDeduction: 0, otherDeduction: 0, totalDeductions: 0, netPay: 0 };
const pay = (basic: number) => ({ effectiveFrom: from, basic, da: 0, hra: 0, conveyance: 0, otherAllowance: 0, otRatePerHour: 0 });

describe("two salaries from the same date", () => {
  it("admin payroll uses the one saved last", async () => {
    const twice = await makeEmployee();
    await prisma.salaryStructure.create({ data: { employeeId: twice.id, ...pay(10000) } });
    await prisma.salaryStructure.create({ data: { employeeId: twice.id, ...pay(20000) } });
    const once = await makeEmployee();
    await prisma.salaryStructure.create({ data: { employeeId: once.id, ...pay(20000) } });

    const run = await createOrRefreshRun(2037, 1, ADMIN);
    const slip = (id: number) => prisma.payslip.findFirstOrThrow({ where: { runId: run.id, employeeId: id } });
    expect((await slip(twice.id)).basic).toBe((await slip(once.id)).basic);
  });

  it("HR payroll uses the one saved last", async () => {
    const code = `SD${Date.now()}`;
    const twice = await prisma.hrEmployee.create({ data: { empCode: `${code}A`, name: "Saved twice" } });
    await prisma.hrSalaryStructure.create({ data: { hrEmployeeId: twice.id, ...pay(10000) } });
    await prisma.hrSalaryStructure.create({ data: { hrEmployeeId: twice.id, ...pay(20000) } });
    const once = await prisma.hrEmployee.create({ data: { empCode: `${code}B`, name: "Saved once" } });
    await prisma.hrSalaryStructure.create({ data: { hrEmployeeId: once.id, ...pay(20000) } });

    const run = await createOrRefreshHrRun(2037, 2, HR);
    const slip = (id: number) => prisma.hrPayslip.findFirstOrThrow({ where: { runId: run.id, hrEmployeeId: id } });
    expect((await slip(twice.id)).basic).toBe((await slip(once.id)).basic);
  });
});

describe("saving a salary", () => {
  it("for a date that already has one changes that line instead of adding another", async () => {
    const e = await makeEmployee();
    const first = await saveSalary("ADMIN", e.id, pay(10000));
    const again = await saveSalary("ADMIN", e.id, { ...pay(20000), hra: 3082 });
    expect(first.changed).toBe(false);
    expect(again).toEqual({ id: first.id, changed: true });
    const rows = await prisma.salaryStructure.findMany({ where: { employeeId: e.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ basic: 20000, hra: 3082 });
  });

  it("for a new date adds a line and keeps the old one for earlier months", async () => {
    const e = await makeEmployee();
    await saveSalary("ADMIN", e.id, pay(10000));
    await saveSalary("ADMIN", e.id, { ...pay(12000), effectiveFrom: new Date("2037-03-01") });
    const rows = await prisma.salaryStructure.findMany({ where: { employeeId: e.id }, orderBy: { effectiveFrom: "asc" } });
    expect(rows.map((r) => r.basic)).toEqual([10000, 12000]);
  });

  it("for HR changes the HR line, and only that", async () => {
    const h = await prisma.hrEmployee.create({ data: { empCode: `SV${Date.now()}`, name: "HR save" } });
    await saveSalary("HR", h.id, pay(10000));
    await saveSalary("HR", h.id, pay(15000));
    const rows = await prisma.hrSalaryStructure.findMany({ where: { hrEmployeeId: h.id } });
    expect(rows.map((r) => r.basic)).toEqual([15000]);
  });

  it("when duplicates already exist, changes the newest one", async () => {
    const e = await makeEmployee();
    await prisma.salaryStructure.create({ data: { employeeId: e.id, ...pay(10000) } });
    const newest = await prisma.salaryStructure.create({ data: { employeeId: e.id, ...pay(11000) } });
    const r = await saveSalary("ADMIN", e.id, pay(30000));
    expect(r.id).toBe(newest.id);
    expect((await prisma.salaryStructure.findUniqueOrThrow({ where: { id: newest.id } })).basic).toBe(30000);
  });
});

describe("deleting a salary", () => {
  // The closed months made here would otherwise count as "later closed months" in other test files.
  afterAll(async () => {
    await prisma.payrollRun.deleteMany({ where: { year: 2038 } });
    await prisma.hrPayrollRun.deleteMany({ where: { year: 2038 } });
  });
  const at = (d: string, basic = 10000) => ({ ...pay(basic), effectiveFrom: new Date(d) });
  // A closed month with a payslip for this person; the month is unique, so each test takes its own.
  async function closedMonth(side: "ADMIN" | "HR", ownerId: number, year: number, month: number, status: "FINAL" | "LOCKED" = "FINAL") {
    if (side === "HR") {
      const run = await prisma.hrPayrollRun.create({ data: { year, month, status } });
      await prisma.hrPayslip.create({ data: { runId: run.id, hrEmployeeId: ownerId, ...slipFigures } });
    } else {
      const run = await prisma.payrollRun.create({ data: { year, month, status } });
      await prisma.payslip.create({ data: { runId: run.id, employeeId: ownerId, ...slipFigures } });
    }
  }

  it("removes a line that no closed month was paid from", async () => {
    const e = await makeEmployee();
    const s = await saveSalary("ADMIN", e.id, at("2038-01-01"));
    expect(await deleteSalary("ADMIN", e.id, s.id)).toEqual({ ok: true });
    expect(await prisma.salaryStructure.count({ where: { employeeId: e.id } })).toBe(0);
  });

  it("refuses while a final or locked month was paid from it, and names the months", async () => {
    const e = await makeEmployee();
    const s = await saveSalary("ADMIN", e.id, at("2038-02-01"));
    await closedMonth("ADMIN", e.id, 2038, 2);
    await closedMonth("ADMIN", e.id, 2038, 3, "LOCKED");
    expect(await deleteSalary("ADMIN", e.id, s.id)).toEqual({ ok: false, months: ["2038-02", "2038-03"] });
    expect(await prisma.salaryStructure.count({ where: { id: s.id } })).toBe(1);
  });

  it("removes a line whose closed months were paid from a later salary", async () => {
    const e = await makeEmployee();
    const old = await saveSalary("ADMIN", e.id, at("2038-04-01"));
    await saveSalary("ADMIN", e.id, at("2038-05-01", 12000));
    await closedMonth("ADMIN", e.id, 2038, 5);
    expect(await deleteSalary("ADMIN", e.id, old.id)).toEqual({ ok: true });
  });

  it("always removes the older of two lines from the same date, which was never in force", async () => {
    const e = await makeEmployee();
    const older = await prisma.salaryStructure.create({ data: { employeeId: e.id, ...at("2038-06-01") } });
    await prisma.salaryStructure.create({ data: { employeeId: e.id, ...at("2038-06-01", 12000) } });
    await closedMonth("ADMIN", e.id, 2038, 6);
    expect(await deleteSalary("ADMIN", e.id, older.id)).toEqual({ ok: true });
  });

  it("ignores closed months in which this person was not paid", async () => {
    const e = await makeEmployee();
    const other = await makeEmployee();
    const s = await saveSalary("ADMIN", e.id, at("2038-07-01"));
    await closedMonth("ADMIN", other.id, 2038, 7);
    expect(await deleteSalary("ADMIN", e.id, s.id)).toEqual({ ok: true });
  });

  it("for HR looks at HR's months only", async () => {
    const e = await makeEmployee();
    const h = await prisma.hrEmployee.create({ data: { empCode: `DL${Date.now()}`, name: "HR delete" } });
    const s = await saveSalary("HR", h.id, at("2038-08-01"));
    await closedMonth("ADMIN", e.id, 2038, 8);
    expect(await deleteSalary("HR", h.id, s.id)).toEqual({ ok: true });
    const t = await saveSalary("HR", h.id, at("2038-09-01"));
    await closedMonth("HR", h.id, 2038, 9);
    expect(await deleteSalary("HR", h.id, t.id)).toEqual({ ok: false, months: ["2038-09"] });
  });

  it("does nothing to a salary of another person", async () => {
    const e = await makeEmployee();
    const other = await makeEmployee();
    const s = await saveSalary("ADMIN", other.id, at("2038-10-01"));
    expect(await deleteSalary("ADMIN", e.id, s.id)).toEqual({ ok: false, months: [] });
    expect(await prisma.salaryStructure.count({ where: { id: s.id } })).toBe(1);
  });
});
