import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import { rebuildDays } from "@/lib/attendance/rebuild";
import { assertMonthOpen, MonthLockedError } from "@/lib/payroll/lock";
import { makeEmployee } from "./helpers";

const t = (s: string) => new Date(s);

describe("rebuildDays", () => {
  it("turns punches into days and leaves manual overrides alone", async () => {
    const e = await makeEmployee();
    await prisma.punch.createMany({ data: [
      { employeeId: e.id, timestamp: t("2026-11-02T09:00:00"), source: "DEVICE" },
      { employeeId: e.id, timestamp: t("2026-11-02T17:05:00"), source: "DEVICE" },
      { employeeId: e.id, timestamp: t("2026-11-03T09:02:00"), source: "DEVICE" },
    ] });
    await prisma.attendanceDay.create({ data: { employeeId: e.id, date: "2026-11-04", status: "L", manualOverride: true } });
    await rebuildDays(e.id, "2026-11-02", "2026-11-04");
    const days = await prisma.attendanceDay.findMany({ where: { employeeId: e.id }, orderBy: { date: "asc" } });
    expect(days.map((d) => [d.date, d.status])).toEqual([["2026-11-02", "P"], ["2026-11-03", "MP"], ["2026-11-04", "L"]]);
  });
});

describe("assertMonthOpen", () => {
  it("throws for a locked month and passes for an open one", async () => {
    await prisma.payrollRun.create({ data: { year: 2025, month: 1, status: "LOCKED" } });
    await expect(assertMonthOpen(2025, 1)).rejects.toBeInstanceOf(MonthLockedError);
    await expect(assertMonthOpen(2025, 2)).resolves.toBeUndefined();
  });
});
