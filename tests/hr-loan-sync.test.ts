import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { generateHrEmployees } from "@/lib/hr/generate";
import { createOrRefreshHrRun, finalizeHrRun } from "@/lib/hr/payroll";
import { makeEmployee, HR } from "./helpers";

beforeEach(async () => {
  await prisma.hrPayrollRun.deleteMany();
  await prisma.hrEmployee.deleteMany();
  await prisma.loan.deleteMany();
  await prisma.employee.updateMany({ data: { pfEsiCovered: false } });
});

type L = { type?: "LOAN" | "ADVANCE"; amount?: number; emi?: number; startMonth?: string; balance?: number; status?: string };
const fields = (l: L) => ({ type: l.type ?? ("LOAN" as const), amount: l.amount ?? 5000, emi: l.emi ?? 500, startMonth: l.startMonth ?? "2034-01", balance: l.balance ?? l.amount ?? 5000, status: l.status ?? "OPEN" });
const adminLoan = (employeeId: number, l: L = {}) => prisma.loan.create({ data: { employeeId, ...fields(l) } });

/** A worker HR has already generated, before any loan. */
async function worker() {
  const e = await makeEmployee({ pfEsiCovered: true });
  await generateHrEmployees(HR.id);
  const hr = await prisma.hrEmployee.findUniqueOrThrow({ where: { sourceEmployeeId: e.id } });
  const own = (l: L = {}) => prisma.hrLoan.create({ data: { hrEmployeeId: hr.id, ...fields(l) } });
  return { e, hr, own, loans: () => prisma.hrLoan.findMany({ where: { hrEmployeeId: hr.id }, orderBy: { id: "asc" } }) };
}

describe("Generate Employee run again brings the admin's loans to HR", () => {
  it("adds new loans and advances with the balance still owed, once", async () => {
    const w = await worker();
    const a = await adminLoan(w.e.id, { balance: 3500 });
    await adminLoan(w.e.id, { type: "ADVANCE", amount: 2000, emi: 2000 });
    const r = await generateHrEmployees(HR.id);
    expect(r.loansAdded).toBe(2);
    const got = await w.loans();
    expect(got.map((l) => [l.type, l.amount, l.balance])).toEqual([["LOAN", 5000, 3500], ["ADVANCE", 2000, 2000]]);
    expect(got[0].sourceLoanId).toBe(a.id);
    expect((await generateHrEmployees(HR.id)).loansAdded).toBe(0);
    expect(await w.loans()).toHaveLength(2);
  });

  it("does not bring loans that are already closed", async () => {
    const w = await worker();
    await adminLoan(w.e.id, { status: "CLOSED", balance: 0 });
    await generateHrEmployees(HR.id);
    expect(await w.loans()).toHaveLength(0);
  });

  it("leaves HR's own balance alone, and never brings a loan HR has finished back", async () => {
    const w = await worker();
    const a = await adminLoan(w.e.id, { amount: 500, emi: 500 });
    await prisma.salaryStructure.create({ data: { employeeId: w.e.id, effectiveFrom: new Date("2033-01-01"), basic: 10000 } });
    await prisma.hrSalaryStructure.create({ data: { hrEmployeeId: w.hr.id, effectiveFrom: new Date("2033-01-01"), basic: 10000 } });
    await prisma.hrAttendanceDay.createMany({ data: Array.from({ length: 20 }, (_, i) => ({ hrEmployeeId: w.hr.id, date: `2034-01-${String(i + 2).padStart(2, "0")}`, status: "P" as const })) });
    await generateHrEmployees(HR.id);
    await finalizeHrRun((await createOrRefreshHrRun(2034, 1, HR)).id, HR);
    await generateHrEmployees(HR.id);
    expect((await w.loans()).map((l) => [l.balance, l.status])).toEqual([[0, "CLOSED"]]);
    expect((await prisma.loan.findUniqueOrThrow({ where: { id: a.id } })).balance).toBe(500);
  });

  it("closes HR's copy when the admin wrote the loan off, but not when the admin's EMIs finished it", async () => {
    const w = await worker();
    const off = await adminLoan(w.e.id);
    const paid = await adminLoan(w.e.id, { type: "ADVANCE", amount: 900 });
    await generateHrEmployees(HR.id);
    await prisma.loan.update({ where: { id: off.id }, data: { status: "CLOSED" } });
    await prisma.loan.update({ where: { id: paid.id }, data: { status: "CLOSED", balance: 0 } });
    expect((await generateHrEmployees(HR.id)).loansClosed).toBe(1);
    expect((await w.loans()).map((l) => l.status)).toEqual(["CLOSED", "OPEN"]);
  });
});

describe("loans HR already has are not doubled", () => {
  it("recognises a copy made before loans were tracked, even one HR has closed", async () => {
    const w = await worker();
    const a = await adminLoan(w.e.id);
    await w.own({ balance: 1000, status: "CLOSED" });
    const r = await generateHrEmployees(HR.id);
    expect([r.loansAdded, (await w.loans()).map((l) => l.sourceLoanId)]).toEqual([0, [a.id]]);
  });

  it("recognises one HR typed in for the balance still owed", async () => {
    const w = await worker();
    const a = await adminLoan(w.e.id, { amount: 5000, balance: 3500 });
    await w.own({ amount: 3500, startMonth: "2034-03" });
    await generateHrEmployees(HR.id);
    expect((await w.loans()).map((l) => [l.sourceLoanId, l.balance])).toEqual([[a.id, 3500]]);
  });

  it("does not mistake an old finished advance for a new one of the same size", async () => {
    const w = await worker();
    await w.own({ type: "ADVANCE", amount: 2000, balance: 0, status: "CLOSED", startMonth: "2033-05" });
    await adminLoan(w.e.id, { type: "ADVANCE", amount: 2000 });
    expect((await generateHrEmployees(HR.id)).loansAdded).toBe(1);
  });

  it("asks HR to look when it has a different open loan of the same kind, and adds nothing", async () => {
    const w = await worker();
    await w.own({ amount: 7000 });
    await adminLoan(w.e.id, { amount: 5000 });
    const r = await generateHrEmployees(HR.id);
    expect(r.loansToCheck).toEqual([w.hr.empCode]);
    expect(await w.loans()).toHaveLength(1);
  });

  it("two equal loans of the admin need two at HR", async () => {
    const w = await worker();
    await adminLoan(w.e.id);
    await adminLoan(w.e.id);
    expect((await generateHrEmployees(HR.id)).loansAdded).toBe(2);
    expect((await generateHrEmployees(HR.id)).loansAdded).toBe(0);
  });
});
