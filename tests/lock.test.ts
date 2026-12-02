import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import { rebuildDays } from "@/lib/attendance/rebuild";
import { makeEmployee } from "./helpers";

describe("locked month", () => {
  it("rebuilding attendance leaves a locked month untouched", async () => {
    const e = await makeEmployee();
    await prisma.payrollRun.create({ data: { year: 2024, month: 6, status: "LOCKED" } });
    await prisma.attendanceDay.create({ data: { employeeId: e.id, date: "2024-06-03", status: "P", workedMinutes: 480 } });
    await prisma.punch.create({ data: { employeeId: e.id, timestamp: new Date("2024-06-03T09:00:00"), source: "MANUAL" } });
    await rebuildDays(e.id, "2024-06-03", "2024-06-03");
    const d = await prisma.attendanceDay.findUniqueOrThrow({ where: { employeeId_date: { employeeId: e.id, date: "2024-06-03" } } });
    expect(d.status).toBe("P");
    expect(d.workedMinutes).toBe(480);
  });
});
