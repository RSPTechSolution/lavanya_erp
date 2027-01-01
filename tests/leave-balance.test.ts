import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import { proRataQuota, computeBalance, leaveDayValue, loadBalances, addAdjustment } from "@/lib/leave/balance";
import { saveLeaveType } from "@/lib/leave/types";
import { makeEmployee } from "./helpers";

const y = (o: Record<number, number>) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));
let k = 0;
const newType = async (quota: number, carryMax = 0) => {
  k++;
  const r = await saveLeaveType({ code: "B" + String.fromCharCode(65 + Math.floor(k / 26)) + String.fromCharCode(65 + (k % 26)), nameEn: `Bal ${k}`, quota, carryMax });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};

describe("proRataQuota", () => {
  it("gives a joiner the months left in the year, rounded to whole days", () => {
    expect(proRataQuota(7, new Date(2027, 6, 10), 2027)).toBe(4); // July–Dec: 3.5 → 4
    expect(proRataQuota(7, new Date(2025, 0, 1), 2027)).toBe(7);
    expect(proRataQuota(7, new Date(2028, 0, 1), 2027)).toBe(0);
    expect(proRataQuota(6, null, 2027)).toBe(6);
    expect(proRataQuota(12, new Date(2027, 0, 20), 2027)).toBe(12);
  });
});

describe("leaveDayValue", () => {
  it("counts a typed L as 1, a typed HD as ½, and nothing without a type", () => {
    expect(leaveDayValue("L", 3)).toBe(1);
    expect(leaveDayValue("HD", 3)).toBe(0.5);
    expect(leaveDayValue("L", null)).toBe(0);
    expect(leaveDayValue("P", 3)).toBe(0);
  });
});

describe("computeBalance", () => {
  const base = { year: 2027, firstYear: 2026, quota: 7, doj: null, adjusted: y({}) };
  it("carries unused days up to the limit", () => {
    expect(computeBalance({ ...base, carryMax: 3, taken: y({ 2026: 2 }) })).toEqual({ opening: 3, quota: 7, adjusted: 0, taken: 0, balance: 10 });
    expect(computeBalance({ ...base, carryMax: 0, taken: y({ 2026: 2 }) }).opening).toBe(0);
  });
  it("never carries a negative year forward", () => {
    expect(computeBalance({ ...base, carryMax: 5, taken: y({ 2026: 9 }) }).opening).toBe(0);
  });
  it("adds adjustments, and shows a negative balance after a quota cut", () => {
    expect(computeBalance({ ...base, carryMax: 0, taken: y({}), adjusted: y({ 2027: 2.5 }) }).balance).toBe(9.5);
    expect(computeBalance({ ...base, quota: 6, carryMax: 0, taken: y({ 2027: 8 }) }).balance).toBe(-2);
  });
  it("starts a year before the first year with nothing carried", () => {
    expect(computeBalance({ ...base, firstYear: 2027, carryMax: 30, taken: y({ 2027: 1 }) })).toEqual({ opening: 0, quota: 7, adjusted: 0, taken: 1, balance: 6 });
  });
  it("gives nothing for a year before joining", () => {
    expect(computeBalance({ ...base, doj: new Date(2028, 2, 1), carryMax: 5, taken: y({}) })).toEqual({ opening: 0, quota: 0, adjusted: 0, taken: 0, balance: 0 });
  });
});

describe("loadBalances", () => {
  it("counts the Admin days: whole days, half days, and no untyped leave", async () => {
    const cl = await newType(7);
    const e = await makeEmployee();
    await prisma.attendanceDay.createMany({ data: [
      { employeeId: e.id, date: "2031-02-03", status: "L", leaveTypeId: cl, manualOverride: true },
      { employeeId: e.id, date: "2031-02-04", status: "L", leaveTypeId: cl, manualOverride: true },
      { employeeId: e.id, date: "2031-02-05", status: "HD", leaveTypeId: cl, manualOverride: true },
      { employeeId: e.id, date: "2031-02-06", status: "L", manualOverride: true },
    ] });
    const b = (await loadBalances("ADMIN", [e.id], 2031)).get(e.id)!.get(cl)!;
    expect(b).toMatchObject({ taken: 2.5, quota: 7, balance: 4.5 });
  });

  it("carries the year before into this one from the first year the app has days", async () => {
    const el = await newType(10, 4);
    const e = await makeEmployee();
    await prisma.employee.update({ where: { id: e.id }, data: { doj: new Date(2015, 0, 1) } });
    await prisma.attendanceDay.create({ data: { employeeId: e.id, date: "2030-06-01", status: "L", leaveTypeId: el, manualOverride: true } });
    // 2030: 10 − 1 = 9 left, 4 carry. Years before 2030 have no days, so they carry nothing.
    expect((await loadBalances("ADMIN", [e.id], 2031)).get(e.id)!.get(el)).toEqual({ opening: 4, quota: 10, adjusted: 0, taken: 0, balance: 14 });
  });

  it("counts the HR days HR sees: Admin's leave unless HR changed that day", async () => {
    const cl = await newType(7);
    const e = await makeEmployee();
    const hr = await prisma.hrEmployee.create({ data: { empCode: `H${e.empCode}`, name: e.name, sourceEmployeeId: e.id } });
    await prisma.attendanceDay.createMany({ data: [
      { employeeId: e.id, date: "2031-03-03", status: "L", leaveTypeId: cl, manualOverride: true },
      { employeeId: e.id, date: "2031-03-04", status: "L", leaveTypeId: cl, manualOverride: true },
    ] });
    await prisma.hrAttendanceDay.create({ data: { hrEmployeeId: hr.id, date: "2031-03-04", status: "P", manualOverride: true } });
    expect((await loadBalances("HR", [hr.id], 2031)).get(hr.id)!.get(cl)!.taken).toBe(1);
    expect((await loadBalances("ADMIN", [e.id], 2031)).get(e.id)!.get(cl)!.taken).toBe(2);
  });

  it("gives every type a row, even one never taken", async () => {
    const e = await makeEmployee();
    const rows = (await loadBalances("ADMIN", [e.id], 2031)).get(e.id)!;
    const cl = await prisma.leaveType.findUnique({ where: { code: "CL" } });
    expect(rows.get(cl!.id)).toMatchObject({ quota: 7, taken: 0, balance: 7 });
  });
});

describe("addAdjustment", () => {
  it("adds to the balance of its own side only", async () => {
    const cl = await newType(7);
    const e = await makeEmployee();
    const hr = await prisma.hrEmployee.create({ data: { empCode: `H${e.empCode}`, name: e.name, sourceEmployeeId: e.id } });
    expect(await addAdjustment({ side: "ADMIN", personId: e.id, leaveTypeId: cl, year: 2031, days: 3, reason: "Opening balance", userId: 1 })).toEqual({ ok: true });
    expect((await loadBalances("ADMIN", [e.id], 2031)).get(e.id)!.get(cl)).toMatchObject({ adjusted: 3, balance: 10 });
    expect((await loadBalances("HR", [hr.id], 2031)).get(hr.id)!.get(cl)).toMatchObject({ adjusted: 0, balance: 7 });
  });
  it("refuses a short reason and days that are not whole or half", async () => {
    const e = await makeEmployee();
    const cl = await newType(7);
    const base = { side: "ADMIN" as const, personId: e.id, leaveTypeId: cl, year: 2031, userId: 1 };
    expect(await addAdjustment({ ...base, days: 2, reason: "ok" })).toEqual({ ok: false, error: "shortReason" });
    expect(await addAdjustment({ ...base, days: 0.3, reason: "Opening balance" })).toEqual({ ok: false, error: "badDays" });
    expect(await addAdjustment({ ...base, days: 0, reason: "Opening balance" })).toEqual({ ok: false, error: "badDays" });
  });
});
