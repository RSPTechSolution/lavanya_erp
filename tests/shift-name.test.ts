import { describe, it, expect } from "vitest";
// Two shifts with one name used to crash the Shifts page with "Application error".
import { prisma } from "@/lib/db";
import { writeShift } from "@/lib/attendance/shifts";

const times = { start: "09:00", end: "17:00", fullDayHours: 8, halfDayHours: 4, graceMinutes: 15, otAllowed: false, otAfterHours: 8, breakMinutes: 30 };

describe("saving a shift", () => {
  it("adds a shift with a new name", async () => {
    const name = `Day ${Date.now()}`;
    const r = await writeShift(null, { name, ...times });
    expect(r.ok).toBe(true);
    expect(await prisma.shift.count({ where: { name } })).toBe(1);
  });

  it("refuses a second shift with a name already used, in any case, without an error page", async () => {
    const name = `Night ${Date.now()}`;
    await writeShift(null, { name, ...times });
    await expect(writeShift(null, { name, ...times })).resolves.toEqual({ ok: false, taken: name });
    await expect(writeShift(null, { name: name.toUpperCase(), ...times })).resolves.toEqual({ ok: false, taken: name.toUpperCase() });
    expect(await prisma.shift.count({ where: { name } })).toBe(1);
  });

  it("refuses renaming a shift to another shift's name, and keeps both as they were", async () => {
    const a = `A ${Date.now()}`, b = `B ${Date.now()}`;
    const sa = await writeShift(null, { name: a, ...times });
    await writeShift(null, { name: b, ...times });
    if (!sa.ok) throw new Error("setup");
    await expect(writeShift(sa.shift.id, { name: b, ...times, graceMinutes: 5 })).resolves.toEqual({ ok: false, taken: b });
    expect((await prisma.shift.findUniqueOrThrow({ where: { id: sa.shift.id } })).name).toBe(a);
  });

  it("saves a shift under its own name", async () => {
    const name = `Same ${Date.now()}`;
    const s = await writeShift(null, { name, ...times });
    if (!s.ok) throw new Error("setup");
    const r = await writeShift(s.shift.id, { name, ...times, graceMinutes: 20 });
    expect(r.ok).toBe(true);
    expect((await prisma.shift.findUniqueOrThrow({ where: { id: s.shift.id } })).graceMinutes).toBe(20);
  });
});
