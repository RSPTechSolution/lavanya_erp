import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import { rebuildDays } from "@/lib/attendance/rebuild";
import { recalcShift } from "@/lib/attendance/recalc-shift";
import { makeEmployee } from "./helpers";

describe("recalcShift", () => {
  it("works out the days again when a shift's break changes", async () => {
    const s = await prisma.shift.create({ data: { name: `Recalc ${Date.now()}`, start: "09:00", end: "17:00", breakMinutes: 0 } });
    const e = await makeEmployee();
    await prisma.employee.update({ where: { id: e.id }, data: { shiftId: s.id } });
    await prisma.punch.createMany({ data: [
      { employeeId: e.id, timestamp: new Date("2025-03-04T09:00:00"), source: "DEVICE" },
      { employeeId: e.id, timestamp: new Date("2025-03-04T17:00:00"), source: "DEVICE" },
    ] });
    await rebuildDays(e.id, "2025-03-04", "2025-03-04");
    const day = () => prisma.attendanceDay.findUniqueOrThrow({ where: { employeeId_date: { employeeId: e.id, date: "2025-03-04" } } });
    expect((await day()).workedMinutes).toBe(480);

    await prisma.shift.update({ where: { id: s.id }, data: { breakMinutes: 30 } });
    await recalcShift(s.id, "2025-03-01", "2025-03-31");
    expect((await day()).workedMinutes).toBe(450);
  });
});
