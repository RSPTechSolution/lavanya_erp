import { describe, it, expect } from "vitest";
// A salary saved twice for the same date: the later save is the one in force, everywhere.
import { prisma } from "@/lib/db";
import { createOrRefreshRun } from "@/lib/payroll/run";
import { createOrRefreshHrRun } from "@/lib/hr/payroll";
import { saveSalary } from "@/lib/payroll/salary";
import { makeEmployee, ADMIN, HR } from "./helpers";

const from = new Date("2037-01-01");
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
