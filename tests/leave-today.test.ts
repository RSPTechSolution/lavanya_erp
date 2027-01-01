import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import { onLeaveToday } from "@/lib/leave/today";
import { saveLeaveType } from "@/lib/leave/types";
import { makeEmployee, ADMIN, HR } from "./helpers";

const type = async (code: string) => {
  const r = await saveLeaveType({ code, nameEn: `Today ${code}`, quota: 5, carryMax: 0 });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};

describe("onLeaveToday", () => {
  it("lists full and half days of leave on the date, not the people at work", async () => {
    const t = await type("TDA");
    const a = await makeEmployee(), b = await makeEmployee(), c = await makeEmployee();
    await prisma.attendanceDay.create({ data: { employeeId: a.id, date: "2048-02-03", status: "L", leaveTypeId: t, manualOverride: true } });
    await prisma.attendanceDay.create({ data: { employeeId: b.id, date: "2048-02-03", status: "HD", leaveTypeId: t, manualOverride: true } });
    await prisma.attendanceDay.create({ data: { employeeId: c.id, date: "2048-02-03", status: "P" } });
    const mine = (await onLeaveToday(ADMIN, "2048-02-03")).filter((x) => [a.id, b.id, c.id].includes(x.id));
    expect(mine).toEqual([
      { id: a.id, name: a.name, code: a.empCode, leaveCode: "TDA", half: false },
      { id: b.id, name: b.name, code: b.empCode, leaveCode: "TDA", half: true },
    ]);
  });

  it("shows HR its own days", async () => {
    const t = await type("TDB");
    const e = await makeEmployee();
    const hr = await prisma.hrEmployee.create({ data: { empCode: `H${e.empCode}`, name: e.name, sourceEmployeeId: e.id } });
    await prisma.hrAttendanceDay.create({ data: { hrEmployeeId: hr.id, date: "2048-02-04", status: "L", leaveTypeId: t, manualOverride: true } });
    const mine = (await onLeaveToday(HR, "2048-02-04")).filter((x) => x.id === hr.id);
    expect(mine).toEqual([{ id: hr.id, name: hr.name, code: hr.empCode, leaveCode: "TDB", half: false }]);
    expect((await onLeaveToday(ADMIN, "2048-02-04")).some((x) => x.id === e.id)).toBe(false);
  });
});
