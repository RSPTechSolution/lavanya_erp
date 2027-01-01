import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import { bulkMarkDay, bulkFromPunches } from "@/lib/attendance/bulk";
import { rebuildDays } from "@/lib/attendance/rebuild";
import { markLeaveDay } from "@/lib/leave/mark";
import { saveLeaveType } from "@/lib/leave/types";
import { makeEmployee } from "./helpers";

// March 2047: the 4th is a Thursday.
const punch = (employeeId: number, at: string) => prisma.punch.create({ data: { employeeId, timestamp: new Date(at), source: "DEVICE" } });
const day = (employeeId: number, date: string) => prisma.attendanceDay.findUnique({ where: { employeeId_date: { employeeId, date } } });
let k = 0;
const newType = async (quota: number) => {
  k++;
  const r = await saveLeaveType({ code: "B" + String.fromCharCode(65 + k) + String.fromCharCode(65 + ((k * 7) % 26)), nameEn: `Bulk ${k}`, quota, carryMax: 0 });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};

describe("bulkMarkDay", () => {
  it("marks everyone Present and clears the day's times, keeping machine punches", async () => {
    const a = await makeEmployee(), b = await makeEmployee();
    await punch(a.id, "2047-03-04T09:00:00"); await punch(a.id, "2047-03-04T18:00:00");
    await rebuildDays(a.id, "2047-03-04", "2047-03-04");
    expect((await day(a.id, "2047-03-04"))?.inTime).not.toBeNull();

    expect(await bulkMarkDay({ side: "ADMIN", ids: [a.id, b.id], date: "2047-03-04", status: "P", leaveTypeId: null, userId: 1 })).toEqual({ ok: true, done: 2, absent: 0 });
    expect(await day(a.id, "2047-03-04")).toMatchObject({ status: "P", inTime: null, outTime: null, workedMinutes: 0, lateMinutes: 0, otMinutes: 0, manualOverride: true });
    expect(await day(b.id, "2047-03-04")).toMatchObject({ status: "P", manualOverride: true });
    expect(await prisma.punch.count({ where: { employeeId: a.id } })).toBe(2);

    // From punches brings the machine times back.
    expect(await bulkFromPunches({ side: "ADMIN", ids: [a.id], date: "2047-03-04" })).toEqual({ ok: true, done: 1 });
    const back = await day(a.id, "2047-03-04");
    expect(back?.manualOverride).toBe(false);
    expect(back?.inTime).not.toBeNull();
    expect(back?.status).toBe("P");
  });

  it("gives Absent to someone with no leave left, and counts it", async () => {
    const t = await newType(1);
    const a = await makeEmployee(), b = await makeEmployee();
    expect(await markLeaveDay({ side: "ADMIN", personId: a.id, date: "2047-03-02", status: "L", leaveTypeId: t, userId: 1, remarks: null })).toEqual({ ok: true });
    expect(await bulkMarkDay({ side: "ADMIN", ids: [a.id, b.id], date: "2047-03-05", status: "L", leaveTypeId: t, userId: 1 })).toEqual({ ok: true, done: 2, absent: 1 });
    expect(await day(a.id, "2047-03-05")).toMatchObject({ status: "A", leaveTypeId: null, manualOverride: true });
    expect(await day(b.id, "2047-03-05")).toMatchObject({ status: "L", leaveTypeId: t, inTime: null });
  });

  it("changes nobody in a locked month", async () => {
    const run = await prisma.payrollRun.upsert({ where: { year_month: { year: 2047, month: 4 } }, update: { status: "LOCKED" }, create: { year: 2047, month: 4, status: "LOCKED", createdBy: 1 } });
    try {
      const a = await makeEmployee();
      expect(await bulkMarkDay({ side: "ADMIN", ids: [a.id], date: "2047-04-03", status: "A", leaveTypeId: null, userId: 1 })).toEqual({ ok: false, reason: "locked" });
      expect(await bulkFromPunches({ side: "ADMIN", ids: [a.id], date: "2047-04-03" })).toEqual({ ok: false, reason: "locked" });
      expect(await day(a.id, "2047-04-03")).toBeNull();
    } finally {
      // Other tests read every closed month after theirs; leave none behind.
      await prisma.payrollRun.delete({ where: { id: run.id } });
    }
  });

  it("on the HR side writes HR days only", async () => {
    const e = await makeEmployee();
    await punch(e.id, "2047-03-06T09:00:00"); await punch(e.id, "2047-03-06T17:00:00");
    await rebuildDays(e.id, "2047-03-06", "2047-03-06");
    const before = await day(e.id, "2047-03-06");
    const hr = await prisma.hrEmployee.create({ data: { empCode: `H${e.empCode}`, name: e.name, sourceEmployeeId: e.id } });
    expect(await bulkMarkDay({ side: "HR", ids: [hr.id], date: "2047-03-06", status: "A", leaveTypeId: null, userId: 2 })).toEqual({ ok: true, done: 1, absent: 0 });
    expect(await prisma.hrAttendanceDay.findUnique({ where: { hrEmployeeId_date: { hrEmployeeId: hr.id, date: "2047-03-06" } } })).toMatchObject({ status: "A", inTime: null, manualOverride: true });
    expect(await day(e.id, "2047-03-06")).toEqual(before);
    expect(await prisma.punch.count({ where: { employeeId: e.id } })).toBe(2);
  });
});
