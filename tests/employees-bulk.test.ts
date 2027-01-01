import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import { bulkSetActive, bulkSetDepartment, bulkAssignShift } from "@/lib/employees/bulk";
import { makeEmployee } from "./helpers";

const day = (employeeId: number, date: string) => prisma.attendanceDay.findUnique({ where: { employeeId_date: { employeeId, date } } });

describe("bulk employee changes", () => {
  it("sets people inactive and active again", async () => {
    const a = await makeEmployee(), b = await makeEmployee();
    expect(await bulkSetActive("ADMIN", [a.id, b.id], false)).toBe(2);
    const off = await prisma.employee.findMany({ where: { id: { in: [a.id, b.id] } } });
    expect(off.every((e) => !e.active && e.dol)).toBe(true);
    expect(await bulkSetActive("ADMIN", [a.id], true)).toBe(1);
    expect((await prisma.employee.findUnique({ where: { id: a.id } }))?.active).toBe(true);
  });

  it("sets the department, trimmed, and refuses an empty one", async () => {
    const a = await makeEmployee();
    const hr = await prisma.hrEmployee.create({ data: { empCode: `H${a.empCode}`, name: a.name, sourceEmployeeId: a.id } });
    expect(await bulkSetDepartment("ADMIN", [a.id], "  Packing ")).toBe(1);
    expect((await prisma.employee.findUnique({ where: { id: a.id } }))?.department).toBe("Packing");
    expect(await bulkSetDepartment("HR", [hr.id], "Store")).toBe(1);
    expect((await prisma.hrEmployee.findUnique({ where: { id: hr.id } }))?.department).toBe("Store");
    await expect(bulkSetDepartment("ADMIN", [a.id], "   ")).rejects.toThrow("department");
  });

  it("assigns a shift and works the open days out again under it, keeping hand-set days", async () => {
    const night = await prisma.shift.upsert({ where: { name: "Bulk Night" }, update: {}, create: { name: "Bulk Night", start: "20:00", end: "04:00" } });
    const e = await makeEmployee();
    await prisma.punch.create({ data: { employeeId: e.id, timestamp: new Date("2047-05-06T20:05:00"), source: "DEVICE" } });
    await prisma.punch.create({ data: { employeeId: e.id, timestamp: new Date("2047-05-07T04:02:00"), source: "DEVICE" } });
    await prisma.attendanceDay.create({ data: { employeeId: e.id, date: "2047-05-08", status: "A", manualOverride: true } });

    expect(await bulkAssignShift("ADMIN", [e.id], night.id, "2047-05-10")).toBe(1);
    expect((await prisma.employee.findUnique({ where: { id: e.id } }))?.shiftId).toBe(night.id);
    const d = await day(e.id, "2047-05-06");
    expect(d?.status).toBe("P");
    expect(d?.inTime?.getHours()).toBe(20);
    expect(await day(e.id, "2047-05-08")).toMatchObject({ status: "A", manualOverride: true });
  });
});
