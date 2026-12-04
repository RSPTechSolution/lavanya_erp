import { describe, it, expect } from "vitest";
import { dailySeries, weekRate, payFlow, filingCountdown, labelPunches } from "@/lib/dashboard";

const day = (date: string, status: string, lateMinutes = 0, otMinutes = 0) => ({ date, status, lateMinutes, otMinutes });

describe("dailySeries", () => {
  it("counts present, late and overtime per date and marks off days", () => {
    const s = dailySeries(
      [day("2026-11-02", "P", 10, 30), day("2026-11-02", "MP"), day("2026-11-02", "A"), day("2026-11-02", "HD", 0, 0), day("2026-11-03", "P", 0, 60), day("2026-11-01", "WO")],
      ["2026-11-01", "2026-11-02", "2026-11-03"],
      new Set(["2026-11-01"]),
    );
    expect(s).toEqual([
      { date: "2026-11-01", present: 0, late: 0, otMinutes: 0, off: true },
      { date: "2026-11-02", present: 3, late: 1, otMinutes: 30, off: false },
      { date: "2026-11-03", present: 1, late: 0, otMinutes: 60, off: false },
    ]);
  });
});

describe("weekRate", () => {
  it("averages present share over working days that have records", () => {
    const s = [
      { date: "a", present: 9, late: 0, otMinutes: 0, off: false },
      { date: "b", present: 8, late: 0, otMinutes: 0, off: false },
      { date: "c", present: 0, late: 0, otMinutes: 0, off: true },
    ];
    expect(weekRate(s, 10)).toBeCloseTo(85);
  });
  it("is null with no working days or no staff", () => {
    expect(weekRate([], 10)).toBeNull();
    expect(weekRate([{ date: "a", present: 3, late: 0, otMinutes: 0, off: false }], 0)).toBeNull();
  });
});

describe("payFlow", () => {
  it("splits gross into net and each deduction, dropping empty ones", () => {
    const slip = { gross: 20000, netPay: 17000, pfEmployee: 1800, esiEmployee: 150, lwfEmployee: 5, loanDeduction: 1000, advanceDeduction: 45, otherDeduction: 0 };
    const f = payFlow([slip, slip]);
    expect(f.gross).toBe(40000);
    expect(f.parts.map((p) => [p.key, p.value])).toEqual([
      ["net", 34000],
      ["pf", 3600],
      ["loans", 2090],
      ["esi", 300],
      ["lwf", 10],
    ]);
    expect(f.parts.reduce((t, p) => t + p.value, 0)).toBe(f.gross);
  });
});

describe("filingCountdown", () => {
  it("counts days to the 15th of the month after the payroll month", () => {
    const c = filingCountdown(2026, 11, new Date(2026, 11, 4, 10, 0));
    expect(c.due).toEqual(new Date(2026, 11, 15));
    expect(c.daysLeft).toBe(11);
    expect(c.fill).toBeCloseTo(11 / 15);
  });
  it("never goes below zero and caps the ring at full", () => {
    expect(filingCountdown(2026, 11, new Date(2026, 11, 20)).daysLeft).toBe(0);
    expect(filingCountdown(2026, 12, new Date(2026, 11, 4)).fill).toBe(1);
  });
});

describe("labelPunches", () => {
  it("marks each employee's first punch of the day In and later ones Out", () => {
    const t = (h: number, m: number) => new Date(2026, 11, 4, h, m);
    const out = labelPunches([
      { employeeId: 2, timestamp: t(9, 5) },
      { employeeId: 1, timestamp: t(8, 50) },
      { employeeId: 1, timestamp: t(17, 2) },
    ]);
    expect(out.map((p) => [p.employeeId, p.kind])).toEqual([
      [1, "Out"],
      [2, "In"],
      [1, "In"],
    ]);
  });
});

describe("gateFeed", () => {
  it("shows HR only covered employees' punches, newest first", async () => {
    const { prisma } = await import("@/lib/db");
    const { gateFeed } = await import("@/lib/gate");
    const { generateHrEmployees } = await import("@/lib/hr/generate");
    const { makeEmployee, ADMIN, HR } = await import("./helpers");
    const now = new Date(2031, 0, 6, 12, 0);
    const cov = await makeEmployee({ name: "Covered One", pfEsiCovered: true });
    const unc = await makeEmployee({ name: "Uncovered One", pfEsiCovered: false });
    await generateHrEmployees(HR.id);
    await prisma.punch.createMany({ data: [
      { employeeId: cov.id, timestamp: new Date(2031, 0, 6, 9, 0), source: "MANUAL" },
      { employeeId: unc.id, timestamp: new Date(2031, 0, 6, 9, 5), source: "MANUAL" },
      { employeeId: cov.id, timestamp: new Date(2031, 0, 6, 11, 30), source: "MANUAL" },
    ] });
    const hr = await gateFeed(HR, now);
    expect(hr.items.map((i) => [i.name, i.kind, i.time])).toEqual([["Covered One", "Out", "11:30"], ["Covered One", "In", "09:00"]]);
    const admin = await gateFeed(ADMIN, now);
    expect(admin.items.map((i) => i.name)).toContain("Uncovered One");
  });
});
