import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import { removeEmployee, removeEmployees } from "@/lib/employees/remove";
import { makeEmployee } from "./helpers";

const SLIP = { daysInMonth: 30, paidDays: 30, ncpDays: 0, basic: 0, da: 0, hra: 0, conveyance: 0, otherAllowance: 0, otPay: 0, gross: 0, pfWage: 0, esiWage: 0, pfEmployee: 0, eps: 0, pfEmployerEpf: 0, esiEmployee: 0, esiEmployer: 0, lwfEmployee: 0, lwfEmployer: 0, loanDeduction: 0, advanceDeduction: 0, otherDeduction: 0, totalDeductions: 0, netPay: 0 };
let pin = 97000; // well clear of the device IDs other test files use (essl-parse uses 7001)

/** An employee with something in every related table, and an HR copy with its own data. */
async function withEverything() {
  const p = String(++pin);
  const e = await makeEmployee({ deviceUserId: p });
  await prisma.salaryStructure.create({ data: { employeeId: e.id, effectiveFrom: new Date("2026-04-01"), basic: 10000 } });
  await prisma.punch.create({ data: { employeeId: e.id, timestamp: new Date("2026-12-01T09:00:00"), source: "DEVICE" } });
  await prisma.attendanceDay.create({ data: { employeeId: e.id, date: "2026-12-01", status: "P" } });
  const loan = await prisma.loan.create({ data: { employeeId: e.id, type: "LOAN", amount: 1000, emi: 100, startMonth: "2026-12", balance: 1000 } });
  await prisma.loanSkip.create({ data: { loanId: loan.id, month: "2026-12" } });
  await prisma.deviceLog.create({ data: { serial: "RM-1", pin: p, timestamp: "2026-12-01 09:00:00", employeeId: e.id } });
  await prisma.deviceLog.create({ data: { serial: "RM-1", pin: p, timestamp: "2026-12-02 09:00:00" } }); // not yet turned into a punch
  const hr = await prisma.hrEmployee.create({ data: { sourceEmployeeId: e.id, empCode: `H${e.empCode}`, name: e.name, deviceUserId: p } });
  await prisma.hrSalaryStructure.create({ data: { hrEmployeeId: hr.id, effectiveFrom: new Date("2026-04-01"), basic: 10000 } });
  await prisma.hrAttendanceDay.create({ data: { hrEmployeeId: hr.id, date: "2026-12-01", status: "P" } });
  return { e, hr, p, loan };
}

describe("removeEmployee (Admin)", () => {
  it("deletes the employee, everything of theirs, their HR copy and their machine log lines", async () => {
    const { e, hr, p, loan } = await withEverything();
    const other = await makeEmployee({ deviceUserId: String(++pin) });
    await prisma.deviceLog.create({ data: { serial: "RM-1", pin: other.deviceUserId!, timestamp: "2026-12-01 09:00:00", employeeId: other.id } });

    expect(await removeEmployee("ADMIN", e.id)).toEqual({ ok: true, name: e.name, empCode: e.empCode });

    expect(await prisma.employee.findUnique({ where: { id: e.id } })).toBeNull();
    expect(await prisma.salaryStructure.count({ where: { employeeId: e.id } })).toBe(0);
    expect(await prisma.punch.count({ where: { employeeId: e.id } })).toBe(0);
    expect(await prisma.attendanceDay.count({ where: { employeeId: e.id } })).toBe(0);
    expect(await prisma.loan.count({ where: { employeeId: e.id } })).toBe(0);
    expect(await prisma.loanSkip.count({ where: { loanId: loan.id } })).toBe(0);
    expect(await prisma.deviceLog.count({ where: { pin: p } })).toBe(0);
    expect(await prisma.hrEmployee.findUnique({ where: { id: hr.id } })).toBeNull();
    expect(await prisma.hrSalaryStructure.count({ where: { hrEmployeeId: hr.id } })).toBe(0);
    expect(await prisma.hrAttendanceDay.count({ where: { hrEmployeeId: hr.id } })).toBe(0);
    // Someone else's data stays.
    expect(await prisma.employee.findUnique({ where: { id: other.id } })).not.toBeNull();
    expect(await prisma.deviceLog.count({ where: { pin: other.deviceUserId! } })).toBe(1);
  });

  it("takes their slip out of a draft payroll", async () => {
    const { e } = await withEverything();
    const run = await prisma.payrollRun.create({ data: { year: 2031, month: 1, status: "DRAFT" } });
    await prisma.payslip.create({ data: { runId: run.id, employeeId: e.id, ...SLIP } });
    expect((await removeEmployee("ADMIN", e.id)).ok).toBe(true);
    expect(await prisma.payslip.count({ where: { runId: run.id } })).toBe(0);
    expect(await prisma.payrollRun.findUnique({ where: { id: run.id } })).not.toBeNull();
  });

  it("refuses when their pay is in a final or locked month, and deletes nothing", async () => {
    const { e, hr } = await withEverything();
    const fin = await prisma.payrollRun.create({ data: { year: 2031, month: 2, status: "FINAL" } });
    const lock = await prisma.payrollRun.create({ data: { year: 2031, month: 3, status: "LOCKED" } });
    await prisma.payslip.create({ data: { runId: fin.id, employeeId: e.id, ...SLIP } });
    await prisma.payslip.create({ data: { runId: lock.id, employeeId: e.id, ...SLIP } });
    expect(await removeEmployee("ADMIN", e.id)).toEqual({ ok: false, reason: "closed", months: ["2031-02", "2031-03"] });
    expect(await prisma.employee.findUnique({ where: { id: e.id } })).not.toBeNull();
    expect(await prisma.hrEmployee.findUnique({ where: { id: hr.id } })).not.toBeNull();
  });

  it("refuses when their HR copy's pay is in a final or locked HR month", async () => {
    const { e, hr } = await withEverything();
    const run = await prisma.hrPayrollRun.create({ data: { year: 2031, month: 4, status: "LOCKED" } });
    await prisma.hrPayslip.create({ data: { runId: run.id, hrEmployeeId: hr.id, ...SLIP } });
    expect(await removeEmployee("ADMIN", e.id)).toEqual({ ok: false, reason: "closed", months: ["2031-04"] });
    expect(await prisma.employee.findUnique({ where: { id: e.id } })).not.toBeNull();
  });

  it("says so when the employee is already gone", async () => {
    expect(await removeEmployee("ADMIN", 987654)).toEqual({ ok: false, reason: "gone" });
  });
});

describe("removeEmployee (HR)", () => {
  it("deletes only the HR copy and its data; the Admin employee and machine lines stay", async () => {
    const { e, hr, p } = await withEverything();
    expect(await removeEmployee("HR", hr.id)).toEqual({ ok: true, name: hr.name, empCode: hr.empCode });
    expect(await prisma.hrEmployee.findUnique({ where: { id: hr.id } })).toBeNull();
    expect(await prisma.hrSalaryStructure.count({ where: { hrEmployeeId: hr.id } })).toBe(0);
    expect(await prisma.employee.findUnique({ where: { id: e.id } })).not.toBeNull();
    expect(await prisma.salaryStructure.count({ where: { employeeId: e.id } })).toBe(1);
    expect(await prisma.deviceLog.count({ where: { pin: p } })).toBe(2);
  });

  it("refuses when the HR copy's pay is in a final HR month", async () => {
    const { hr } = await withEverything();
    const run = await prisma.hrPayrollRun.create({ data: { year: 2031, month: 5, status: "FINAL" } });
    await prisma.hrPayslip.create({ data: { runId: run.id, hrEmployeeId: hr.id, ...SLIP } });
    expect(await removeEmployee("HR", hr.id)).toEqual({ ok: false, reason: "closed", months: ["2031-05"] });
    expect(await prisma.hrEmployee.findUnique({ where: { id: hr.id } })).not.toBeNull();
  });
});

describe("removeEmployees (many at once)", () => {
  it("deletes those it can and lists those a final or locked month keeps", async () => {
    const a = await withEverything();
    const b = await withEverything();
    const kept = await withEverything();
    const run = await prisma.payrollRun.create({ data: { year: 2031, month: 6, status: "LOCKED" } });
    await prisma.payslip.create({ data: { runId: run.id, employeeId: kept.e.id, ...SLIP } });

    const r = await removeEmployees("ADMIN", [a.e.id, b.e.id, kept.e.id, 987655]);

    expect(r.deleted).toBe(2);
    expect(r.kept).toEqual([{ name: kept.e.name, empCode: kept.e.empCode }]);
    expect(await prisma.employee.count({ where: { id: { in: [a.e.id, b.e.id] } } })).toBe(0);
    expect(await prisma.employee.findUnique({ where: { id: kept.e.id } })).not.toBeNull();
  });
});
