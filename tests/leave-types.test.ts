import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/db";
import { listLeaveTypes, saveLeaveType, leaveTypeUsage, deleteLeaveType, leaveName } from "@/lib/leave/types";
import { makeEmployee } from "./helpers";

let k = 0;
/** A code no other test uses: Q + three letters (QAAB, QAAC …). */
const code = () => { k++; return "Q" + [676, 26, 1].map((d) => String.fromCharCode(65 + (Math.floor(k / d) % 26))).join(""); };

describe("the leave types the app starts with", () => {
  it("seeds CL 7, SL 6 and EL 0 in the migration", () => {
    const dir = path.join(__dirname, "..", "prisma", "migrations");
    const folder = readdirSync(dir).find((f) => f.endsWith("_leave_types"));
    expect(folder).toBeDefined();
    const sql = readFileSync(path.join(dir, folder!, "migration.sql"), "utf8");
    expect(sql).toMatch(/'CL','Casual Leave',[^)]*,7,0,1\)/);
    expect(sql).toMatch(/'SL','Sick Leave',[^)]*,6,0,2\)/);
    expect(sql).toMatch(/'EL','Earned Leave',[^)]*,0,0,3\)/);
  });

  it("lists them in order", async () => {
    const codes = (await listLeaveTypes()).map((t) => t.code);
    expect(codes.slice(0, 3)).toEqual(["CL", "SL", "EL"]);
  });
});

describe("saveLeaveType", () => {
  it("adds a type with its code in capitals, and edits it", async () => {
    const c = code();
    const r = await saveLeaveType({ code: ` ${c.toLowerCase()} `, nameEn: "Maternity Leave", quota: 10, carryMax: 0 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const saved = await prisma.leaveType.findUnique({ where: { id: r.id } });
    expect(saved?.code).toBe(c);
    expect(await saveLeaveType({ id: r.id, code: c, nameEn: "Maternity Leave", quota: 12, carryMax: 5 })).toEqual({ ok: true, id: r.id });
    expect((await prisma.leaveType.findUnique({ where: { id: r.id } }))?.quota).toBe(12);
  });

  it("refuses bad input", async () => {
    const base = { nameEn: "X Leave", quota: 1, carryMax: 0 };
    expect(await saveLeaveType({ ...base, code: "HD" })).toEqual({ ok: false, error: "reservedCode" });
    expect(await saveLeaveType({ ...base, code: "ABCDE" })).toEqual({ ok: false, error: "badCode" });
    expect(await saveLeaveType({ ...base, code: "C1" })).toEqual({ ok: false, error: "badCode" });
    expect(await saveLeaveType({ ...base, code: "CL" })).toEqual({ ok: false, error: "codeTaken" });
    expect(await saveLeaveType({ ...base, code: code(), quota: -1 })).toEqual({ ok: false, error: "badNumber" });
    expect(await saveLeaveType({ ...base, code: code(), quota: 2.5 })).toEqual({ ok: false, error: "badNumber" });
    expect(await saveLeaveType({ ...base, code: code(), carryMax: -2 })).toEqual({ ok: false, error: "badNumber" });
    expect(await saveLeaveType({ ...base, code: code(), nameEn: "  " })).toEqual({ ok: false, error: "noName" });
  });
});

describe("deleteLeaveType", () => {
  it("turns the days that used it into Leave without a type, and drops its adjustments", async () => {
    const r = await saveLeaveType({ code: code(), nameEn: "Gone Leave", quota: 3, carryMax: 0 });
    if (!r.ok) throw new Error("setup");
    const e = await makeEmployee();
    const hr = await prisma.hrEmployee.create({ data: { empCode: `H${e.empCode}`, name: e.name, sourceEmployeeId: e.id } });
    const a = await prisma.attendanceDay.create({ data: { employeeId: e.id, date: "2031-04-02", status: "L", leaveTypeId: r.id, manualOverride: true } });
    const h = await prisma.hrAttendanceDay.create({ data: { hrEmployeeId: hr.id, date: "2031-04-03", status: "L", leaveTypeId: r.id, manualOverride: true } });
    await prisma.leaveAdjustment.create({ data: { side: "ADMIN", employeeId: e.id, leaveTypeId: r.id, year: 2031, days: 2, reason: "Opening balance", userId: 1 } });

    expect(await leaveTypeUsage(r.id)).toBe(2);
    expect(await deleteLeaveType(r.id)).toEqual({ days: 2 });

    expect(await prisma.leaveType.findUnique({ where: { id: r.id } })).toBeNull();
    expect(await prisma.attendanceDay.findUnique({ where: { id: a.id } })).toMatchObject({ status: "L", leaveTypeId: null });
    expect(await prisma.hrAttendanceDay.findUnique({ where: { id: h.id } })).toMatchObject({ status: "L", leaveTypeId: null });
    expect(await prisma.leaveAdjustment.count({ where: { employeeId: e.id } })).toBe(0);
  });
});

describe("leaveName", () => {
  it("falls back to English when a language has no spelling", () => {
    const t = { nameEn: "Casual Leave", nameHi: null, namePa: "ਅਚਨਚੇਤ ਛੁੱਟੀ" };
    expect(leaveName(t, "hi")).toBe("Casual Leave");
    expect(leaveName(t, "pa")).toBe("ਅਚਨਚੇਤ ਛੁੱਟੀ");
    expect(leaveName(t, "en")).toBe("Casual Leave");
  });
});
