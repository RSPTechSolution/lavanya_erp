import { describe, it, expect, vi, afterEach } from "vitest";
import { prisma } from "@/lib/db";
import { buildEmployeeWorkbook, parseEmployeeWorkbook } from "@/lib/excel/employees";
import { applyEmployeeImport } from "@/lib/excel/applyImport";
import { createOrRefreshRun, finalizeRun, setOtherDeduction } from "@/lib/payroll/run";
import { calcPayslip, DEFAULT_RATES } from "@/lib/payroll/calc";
import { deriveDay } from "@/lib/attendance/derive";
import { receiveAttlog, unknownUsers } from "@/lib/essl/device";
import { makeEmployee, ADMIN, HR } from "./helpers";

const SAL = { basic: 26000, da: 0, hra: 0, conveyance: 0, otherAllowance: 0, otRatePerHour: 0 };
const SHIFT = { start: "09:00", end: "17:00", fullDayHours: 8, halfDayHours: 4, graceMinutes: 15, otAllowed: false, otAfterHours: 8 };
const att = (o: Partial<{ present: number; halfDays: number; paidLeave: number; weeklyOffs: number; holidays: number; otMinutes: number; daysInMonth: number }>) =>
  ({ present: 0, halfDays: 0, paidLeave: 0, weeklyOffs: 0, holidays: 0, otMinutes: 0, daysInMonth: 30, ...o });

describe("C1: re-importing the export keeps leavers as leavers", () => {
  it("does not reactivate an employee or clear the date of leaving", async () => {
    const e = await makeEmployee({ empCode: "LEFT01", name: "Old Hand", active: false });
    await prisma.employee.update({ where: { id: e.id }, data: { dol: new Date("2026-10-15") } });
    const buf = await buildEmployeeWorkbook([{ ...(await prisma.employee.findUniqueOrThrow({ where: { id: e.id } })), mobile: "9876543210", salary: null, shiftName: null }]);
    const { rows, errors } = await parseEmployeeWorkbook(buf);
    expect(errors).toEqual([]);
    await applyEmployeeImport(rows, ADMIN);
    const after = await prisma.employee.findUniqueOrThrow({ where: { id: e.id } });
    expect(after.active).toBe(false);
    expect(after.dol?.toISOString().slice(0, 10)).toBe(new Date("2026-10-15").toISOString().slice(0, 10));
    expect(after.mobile).toBe("9876543210");
  });
});

describe("I1: HR cannot touch a hidden employee's payslip", () => {
  it("rejects setOtherDeduction for a non-covered employee", async () => {
    const hidden = await makeEmployee({ pfEsiCovered: false });
    await prisma.salaryStructure.create({ data: { employeeId: hidden.id, effectiveFrom: new Date("2020-01-01"), basic: 10000 } });
    const run = await createOrRefreshRun(2025, 7, ADMIN);
    await expect(setOtherDeduction(run.id, hidden.id, 5000, HR)).rejects.toThrow();
    const p = await prisma.payslip.findUniqueOrThrow({ where: { runId_employeeId: { runId: run.id, employeeId: hidden.id } } });
    expect(p.otherDeduction).toBe(0);
  });
});

describe("I3: no forged logins from a default secret", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });
  it("refuses to run in production without a real SESSION_SECRET", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SESSION_SECRET", "");
    vi.resetModules();
    await expect(import("@/lib/session").then((m) => m.getSessionSecret())).rejects.toThrow(/SESSION_SECRET/);
  });
});

describe("I4: 26-day basis deducts absences", () => {
  it("pays 22/26 to someone absent 4 working days in a 30-day month", () => {
    const c = calcPayslip(SAL, att({ present: 22, weeklyOffs: 4 }), { pfApplicable: false, esiApplicable: false }, { ...DEFAULT_RATES, dayBasis: 26 }, 0, 0, 0);
    expect(c.basic).toBe(22000);
  });
  it("still pays a full month with no absences", () => {
    const c = calcPayslip(SAL, att({ present: 26, weeklyOffs: 4 }), { pfApplicable: false, esiApplicable: false }, { ...DEFAULT_RATES, dayBasis: 26 }, 0, 0, 0);
    expect(c.basic).toBe(26000);
  });
});

describe("I5: working on an off day never costs pay", () => {
  it("2 hours on a weekly off stays WO with the hours recorded", () => {
    const d = deriveDay([new Date("2026-12-06T10:00:00"), new Date("2026-12-06T12:00:00")], SHIFT, "2026-12-06", false, true);
    expect(d.status).toBe("WO");
    expect(d.workedMinutes).toBe(120);
  });
  it("a single punch on a holiday stays H", () => {
    expect(deriveDay([new Date("2026-12-07T10:00:00")], SHIFT, "2026-12-07", true, false).status).toBe("H");
  });
});

describe("I6: loan recovery is capped at what the pay can cover", () => {
  it("caps the EMI in the slip and recovers only that much", () => {
    const c = calcPayslip(SAL, att({ present: 1 }), { pfApplicable: false, esiApplicable: false }, DEFAULT_RATES, 3000, 0, 0);
    expect(c.gross).toBe(867);
    expect(c.loanDeduction).toBe(867 - 5);
    expect(c.totalDeductions).toBe(867);
    expect(c.netPay).toBe(0);
  });
  it("finalize reduces the balance by the capped amount", async () => {
    const e = await makeEmployee({ pfEsiCovered: false });
    await prisma.salaryStructure.create({ data: { employeeId: e.id, effectiveFrom: new Date("2020-01-01"), basic: 30000 } });
    const loan = await prisma.loan.create({ data: { employeeId: e.id, type: "LOAN", amount: 20000, emi: 8000, startMonth: "2025-09", balance: 20000 } });
    const run = await createOrRefreshRun(2025, 9, ADMIN);
    const p = await prisma.payslip.findUniqueOrThrow({ where: { runId_employeeId: { runId: run.id, employeeId: e.id } } });
    expect(p.loanDeduction).toBeLessThan(8000);
    expect(p.totalDeductions).toBeLessThanOrEqual(p.gross);
    await finalizeRun(run.id, ADMIN);
    expect((await prisma.loan.findUniqueOrThrow({ where: { id: loan.id } })).balance).toBe(20000 - p.loanDeduction);
  });
});

describe("I7: no PF/ESI for employees outside PF/ESI cover", () => {
  it("deducts nothing even if the applicable flags were left ticked", async () => {
    const e = await makeEmployee({ pfEsiCovered: false });
    await prisma.salaryStructure.create({ data: { employeeId: e.id, effectiveFrom: new Date("2020-01-01"), basic: 10000 } });
    const run = await createOrRefreshRun(2025, 8, ADMIN);
    const p = await prisma.payslip.findUniqueOrThrow({ where: { runId_employeeId: { runId: run.id, employeeId: e.id } } });
    expect(p.pfEmployee).toBe(0);
    expect(p.esiEmployee).toBe(0);
    expect(p.pfWage).toBe(0);
  });
});

describe("I2: device pushes are bounded", () => {
  it("ignores punches dated more than a day in the future", async () => {
    await prisma.device.create({ data: { serial: "DEV-FUT", enabled: true } });
    const e = await makeEmployee({ deviceUserId: "7101" });
    const future = new Date(Date.now() + 3 * 86400000);
    const ts = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, "0")}-${String(future.getDate()).padStart(2, "0")} 09:00:00`;
    const r = await receiveAttlog("DEV-FUT", `7101\t${ts}\t0\t15\n`);
    expect(r.stored).toBe(0);
    expect(await prisma.punch.count({ where: { employeeId: e.id } })).toBe(0);
  });
  it("keeps the unknown-ID list short", async () => {
    await prisma.device.create({ data: { serial: "DEV-SPAM", enabled: true } });
    const body = Array.from({ length: 200 }, (_, i) => `${90000 + i}\t2026-12-01 09:00:00\t0\t15`).join("\n");
    await prisma.deviceUser.create({ data: { serial: "DEV-SPAM", pin: "90001", name: "Known Name" } });
    await receiveAttlog("DEV-SPAM", body);
    const list = await unknownUsers("DEV-SPAM");
    expect(list.length).toBe(50);
    expect(list.find((u) => u.pin === "90001")).toMatchObject({ name: "Known Name", waiting: 1 });
  });
});
