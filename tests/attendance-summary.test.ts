import { describe, it, expect } from "vitest";
import { summarizeMonth, monthDates } from "@/lib/attendance/summary";

// November 2026: 30 days, Sundays on 1, 8, 15, 22, 29.
const base = { year: 2026, month: 11, holidays: new Set(["2026-11-08", "2026-11-24"]), weeklyOff: 0, doj: null, dol: null };

describe("summarizeMonth", () => {
  it("lists every date of the month", () => {
    expect(monthDates(2026, 11)).toHaveLength(30);
    expect(monthDates(2026, 2)).toHaveLength(28);
  });

  it("fills unrecorded days: Sundays are weekly offs, holidays are holidays, the rest absent", () => {
    const s = summarizeMonth({ ...base, days: [] });
    // Sundays: 1, 15, 22, 29 (the 8th is a Sunday but also a holiday → holiday)
    expect(s).toMatchObject({ daysInMonth: 30, weeklyOffs: 4, holidays: 2, present: 0, absent: 24 });
  });

  it("counts recorded statuses and overtime", () => {
    const s = summarizeMonth({ ...base, days: [
      { date: "2026-11-02", status: "P", otMinutes: 60 },
      { date: "2026-11-03", status: "HD", otMinutes: 0 },
      { date: "2026-11-04", status: "L", otMinutes: 0 },
      { date: "2026-11-05", status: "MP", otMinutes: 0 },
      { date: "2026-11-01", status: "P", otMinutes: 30 }, // worked on a Sunday
    ] });
    expect(s).toMatchObject({ present: 2, halfDays: 1, paidLeave: 1, missedPunch: 1, otMinutes: 90, weeklyOffs: 3 });
  });

  it("does not pay days before joining or after leaving", () => {
    const s = summarizeMonth({ ...base, doj: new Date("2026-11-16T00:00:00"), dol: new Date("2026-11-20T00:00:00"), days: [] });
    // 16..20 Nov: 16-20 are Mon-Fri → 5 absent, nothing else counted as paid
    expect(s.weeklyOffs + s.holidays).toBe(0);
    expect(s.notEmployed).toBe(25);
  });
});

describe("a half day with leave", () => {
  it("counts half present and half paid leave, so the day is paid in full", () => {
    const s = summarizeMonth({ ...base, days: [
      { date: "2026-11-03", status: "HD", otMinutes: 0, leaveTypeId: 1 },
      { date: "2026-11-04", status: "HD", otMinutes: 0, leaveTypeId: null },
    ] });
    expect(s).toMatchObject({ halfDays: 1, present: 0.5, paidLeave: 0.5 });
  });
});
