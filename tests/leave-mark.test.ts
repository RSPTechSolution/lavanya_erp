import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import { markLeaveDay, markLeaveRange } from "@/lib/leave/mark";
import { loadBalances } from "@/lib/leave/balance";
import { saveLeaveType } from "@/lib/leave/types";
import { makeEmployee } from "./helpers";

// 2043-03-02 is a Monday; Sunday (weekly off 0) is the 9th.
let k = 0;
const newType = async (quota: number) => {
  k++;
  const r = await saveLeaveType({ code: "M" + String.fromCharCode(65 + Math.floor(k / 26)) + String.fromCharCode(65 + (k % 26)), nameEn: `Mark ${k}`, quota, carryMax: 0 });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const left = async (side: "ADMIN" | "HR", id: number, type: number, year = 2043) => (await loadBalances(side, [id], year)).get(id)!.get(type)!.balance;
const day = (employeeId: number, date: string) => prisma.attendanceDay.findUnique({ where: { employeeId_date: { employeeId, date } } });
const admin = (personId: number, date: string, leaveTypeId: number, status: "L" | "HD" = "L") => markLeaveDay({ side: "ADMIN", personId, date, status, leaveTypeId, userId: 1, remarks: null });

describe("markLeaveDay", () => {
  it("uses the balance, and marking the same day again does not count twice", async () => {
    const t = await newType(7);
    const e = await makeEmployee();
    expect(await admin(e.id, "2043-03-03", t)).toEqual({ ok: true });
    expect(await day(e.id, "2043-03-03")).toMatchObject({ status: "L", leaveTypeId: t, manualOverride: true });
    expect(await admin(e.id, "2043-03-03", t)).toEqual({ ok: true });
    expect(await left("ADMIN", e.id, t)).toBe(6);
  });

  it("takes half for a half day", async () => {
    const t = await newType(7);
    const e = await makeEmployee();
    await admin(e.id, "2043-03-04", t, "HD");
    expect(await left("ADMIN", e.id, t)).toBe(6.5);
  });

  it("refuses with no balance and leaves the day as it was", async () => {
    const t = await newType(1);
    const e = await makeEmployee();
    await admin(e.id, "2043-03-03", t);
    const code = (await prisma.leaveType.findUnique({ where: { id: t } }))!.code;
    expect(await admin(e.id, "2043-03-04", t)).toEqual({ ok: false, reason: "noBalance", code, left: 0 });
    expect(await day(e.id, "2043-03-04")).toBeNull();
  });

  it("refuses more leave once a quota cut has made the balance negative", async () => {
    const t = await newType(3);
    const e = await makeEmployee();
    for (const d of ["2043-03-03", "2043-03-04", "2043-03-05"]) await admin(e.id, d, t);
    await prisma.leaveType.update({ where: { id: t }, data: { quota: 1 } });
    expect(await left("ADMIN", e.id, t)).toBe(-2);
    expect((await admin(e.id, "2043-03-06", t)).ok).toBe(false);
  });

  it("gives the balance back when the day becomes something else", async () => {
    const t = await newType(2);
    const e = await makeEmployee();
    await admin(e.id, "2043-03-03", t);
    await prisma.attendanceDay.update({ where: { employeeId_date: { employeeId: e.id, date: "2043-03-03" } }, data: { status: "P", leaveTypeId: null } });
    expect(await left("ADMIN", e.id, t)).toBe(2);
  });
});

describe("markLeaveRange", () => {
  const range = (side: "ADMIN" | "HR", personId: number, leaveTypeId: number, from: string, to: string) => markLeaveRange({ side, personId, leaveTypeId, from, to, userId: 1, remarks: null });

  it("fills working days while the balance lasts, marks the rest absent, and skips the weekly off", async () => {
    const t = await newType(3);
    const e = await makeEmployee();
    const r = await range("ADMIN", e.id, t, "2043-03-02", "2043-03-08");
    expect(r).toEqual({ ok: true, leave: ["2043-03-02", "2043-03-03", "2043-03-04"], absent: ["2043-03-05", "2043-03-06", "2043-03-07"], skipped: ["2043-03-08"] });
    expect(await day(e.id, "2043-03-05")).toMatchObject({ status: "A", leaveTypeId: null, manualOverride: true });
    expect(await day(e.id, "2043-03-08")).toBeNull();
  });

  it("skips a day the person worked", async () => {
    const t = await newType(7);
    const e = await makeEmployee();
    await prisma.attendanceDay.create({ data: { employeeId: e.id, date: "2043-03-03", status: "P", workedMinutes: 480 } });
    const r = await range("ADMIN", e.id, t, "2043-03-02", "2043-03-04");
    expect(r).toMatchObject({ ok: true, leave: ["2043-03-02", "2043-03-04"], skipped: ["2043-03-03"] });
    expect(await day(e.id, "2043-03-03")).toMatchObject({ status: "P" });
  });

  it("charges each day to its own year", async () => {
    const t = await newType(1);
    const e = await makeEmployee();
    const r = await range("ADMIN", e.id, t, "2043-12-30", "2044-01-02");
    expect(r).toEqual({ ok: true, leave: ["2043-12-30", "2044-01-01"], absent: ["2043-12-31", "2044-01-02"], skipped: [] });
  });

  it("writes nothing when a month in the range is locked", async () => {
    const t = await newType(7);
    const e = await makeEmployee();
    await prisma.payrollRun.upsert({ where: { year_month: { year: 2043, month: 9 } }, update: { status: "LOCKED" }, create: { year: 2043, month: 9, status: "LOCKED", createdBy: 1 } });
    try {
      expect(await range("ADMIN", e.id, t, "2043-08-28", "2043-09-02")).toEqual({ ok: false, reason: "locked", month: "2043-09" });
      expect(await prisma.attendanceDay.count({ where: { employeeId: e.id } })).toBe(0);
    } finally {
      // Other test files look at every closed month; leave none behind.
      await prisma.payrollRun.delete({ where: { year_month: { year: 2043, month: 9 } } });
    }
  });

  it("refuses a backwards or year-long range", async () => {
    const t = await newType(7);
    const e = await makeEmployee();
    expect(await range("ADMIN", e.id, t, "2043-03-04", "2043-03-03")).toEqual({ ok: false, reason: "badRange" });
    expect(await range("ADMIN", e.id, t, "2043-01-01", "2044-06-01")).toEqual({ ok: false, reason: "badRange" });
  });

  it("marks HR leave on the HR copy only", async () => {
    const t = await newType(7);
    const e = await makeEmployee();
    const hr = await prisma.hrEmployee.create({ data: { empCode: `H${e.empCode}`, name: e.name, sourceEmployeeId: e.id } });
    await range("HR", hr.id, t, "2043-03-02", "2043-03-03");
    expect(await left("HR", hr.id, t)).toBe(5);
    expect(await left("ADMIN", e.id, t)).toBe(7);
    expect(await prisma.hrAttendanceDay.count({ where: { hrEmployeeId: hr.id, leaveTypeId: t } })).toBe(2);
  });
});
