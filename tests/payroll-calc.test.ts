import { describe, it, expect } from "vitest";
import { calcPayslip, DEFAULT_RATES, type SalaryInput, type AttendanceSummary } from "@/lib/payroll/calc";

const sal = (o: Partial<SalaryInput> = {}): SalaryInput => ({ basic: 10000, da: 2000, hra: 3000, conveyance: 0, otherAllowance: 1000, otRatePerHour: 0, ...o });
const full: AttendanceSummary = { present: 26, halfDays: 0, paidLeave: 0, weeklyOffs: 4, holidays: 0, otMinutes: 0, daysInMonth: 30 };
const flags = { pfApplicable: true, esiApplicable: true };

describe("calcPayslip", () => {
  it("full month under both ceilings", () => {
    const p = calcPayslip(sal(), full, flags, DEFAULT_RATES, 0, 0, 0);
    expect(p).toMatchObject({ paidDays: 30, ncpDays: 0, gross: 16000, pfWage: 12000, pfEmployee: 1440, eps: 1000, pfEmployerEpf: 440, esiEmployee: 120, esiEmployer: 520, lwfEmployee: 5, netPay: 14435 });
  });

  it("PF capped at 15,000 and no ESI above 21,000", () => {
    const p = calcPayslip(sal({ basic: 15000, da: 3000, hra: 4000, otherAllowance: 0 }), full, flags, DEFAULT_RATES, 0, 0, 0);
    expect(p).toMatchObject({ gross: 22000, pfWage: 15000, pfEmployee: 1800, eps: 1250, pfEmployerEpf: 550, esiEmployee: 0, esiEmployer: 0, netPay: 20195 });
  });

  it("half month prorates every component", () => {
    const p = calcPayslip(sal(), { ...full, present: 13, weeklyOffs: 2 }, flags, DEFAULT_RATES, 0, 0, 0);
    expect(p).toMatchObject({ paidDays: 15, ncpDays: 15, gross: 8000, pfEmployee: 720, esiEmployee: 60, netPay: 7215 });
  });

  it("rounds employee ESI up to the next rupee", () => {
    const p = calcPayslip(sal({ basic: 10333 }), full, flags, DEFAULT_RATES, 0, 0, 0);
    expect(p.gross).toBe(16333);
    expect(p.esiEmployee).toBe(123);
  });

  it("skips PF and ESI when not applicable", () => {
    const p = calcPayslip(sal(), full, { pfApplicable: false, esiApplicable: false }, DEFAULT_RATES, 0, 0, 0);
    expect(p).toMatchObject({ pfWage: 0, pfEmployee: 0, eps: 0, pfEmployerEpf: 0, esiEmployee: 0, esiEmployer: 0 });
  });

  it("adds overtime to gross but keeps it out of ESI wages by default", () => {
    const p = calcPayslip(sal({ otRatePerHour: 100 }), { ...full, otMinutes: 120 }, flags, DEFAULT_RATES, 0, 0, 0);
    expect(p.otPay).toBe(200);
    expect(p.gross).toBe(16200);
    expect(p.esiWage).toBe(16000);
  });

  it("26-day basis pays in full at 26 paid days", () => {
    const p = calcPayslip(sal(), { ...full, present: 26, weeklyOffs: 0 }, flags, { ...DEFAULT_RATES, dayBasis: 26 }, 0, 0, 0);
    expect(p.gross).toBe(16000);
  });

  it("subtracts loans, advances and other deductions", () => {
    const p = calcPayslip(sal(), full, flags, DEFAULT_RATES, 2000, 500, 100);
    expect(p.netPay).toBe(14435 - 2600);
    expect(p.totalDeductions).toBe(1440 + 120 + 5 + 2600);
  });

  it("never pays a negative net and flags it", () => {
    const p = calcPayslip(sal(), full, flags, DEFAULT_RATES, 50000, 0, 0);
    expect(p.netPay).toBe(0);
    expect(p.warnings).toContain("NEGATIVE_NET");
  });

  it("no paid days means no LWF and nothing earned", () => {
    const p = calcPayslip(sal(), { ...full, present: 0, weeklyOffs: 0 }, flags, DEFAULT_RATES, 0, 0, 0);
    expect(p).toMatchObject({ gross: 0, lwfEmployee: 0, netPay: 0 });
  });
});
