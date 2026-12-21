import { describe, it, expect } from "vitest";
import type { DayStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { rowState, todayBoard, unlinkedPeople } from "@/lib/essl/today";
import { makeEmployee } from "./helpers";

const DAY = { start: "09:00", end: "17:30" };
const NIGHT = { start: "20:00", end: "05:00" };
const at = (t: string) => new Date(`2035-03-14T${t}:00`); // a Wednesday
const base = { shift: DAY, linked: true, off: null, date: "2035-03-14", now: at("11:00") };
const day = (inT: string | null, outT: string | null, status: DayStatus = "MP") => ({ inTime: inT ? at(inT) : null, outTime: outT ? at(outT) : null, status });

describe("what a worker's line says today", () => {
  it("is working after one punch, and gone after a second", () => {
    expect(rowState({ ...base, day: day("09:05", null) })).toBe("working");
    expect(rowState({ ...base, day: day("09:05", "17:35", "P"), now: at("18:00") })).toBe("left");
  });
  it("says the OUT is missing only once the shift is over", () => {
    expect(rowState({ ...base, day: day("09:05", null), now: at("17:29") })).toBe("working");
    expect(rowState({ ...base, day: day("09:05", null), now: at("23:00") })).toBe("outMissing");
    expect(rowState({ ...base, shift: NIGHT, day: day("20:05", null), now: at("23:00") })).toBe("working");
  });
  it("is not come yet until the shift ends, then absent", () => {
    expect(rowState({ ...base, day: null })).toBe("notCome");
    expect(rowState({ ...base, day: null, now: at("18:00") })).toBe("A");
    expect(rowState({ ...base, shift: NIGHT, day: null, now: at("18:00") })).toBe("notCome");
  });
  it("does not call someone missing on a day off, on leave, or without a machine ID", () => {
    expect(rowState({ ...base, day: null, off: "WO" })).toBe("WO");
    expect(rowState({ ...base, day: day(null, null, "L") })).toBe("L");
    expect(rowState({ ...base, day: null, linked: false })).toBe("noId");
  });
  it("shows someone who came in on a day off as working", () => {
    expect(rowState({ ...base, day: day("09:05", null, "WO"), off: "WO" })).toBe("working");
  });
});

describe("today's board", () => {
  it("has one line per worker, the newest punch first, and counts them", async () => {
    const a = await makeEmployee({ deviceUserId: "35001" });
    const b = await makeEmployee({ deviceUserId: "35002" });
    const c = await makeEmployee({ deviceUserId: "35003" });
    const d = await makeEmployee({});
    const mk = (employeeId: number, date: string, inT: string, outT: string | null, lateMinutes: number, status: "P" | "MP") =>
      prisma.attendanceDay.create({ data: { employeeId, date, inTime: new Date(`${date}T${inT}:00`), outTime: outT ? new Date(`${date}T${outT}:00`) : null, lateMinutes, status } });
    await mk(a.id, "2035-03-14", "09:05", null, 0, "MP");
    await mk(b.id, "2035-03-14", "09:37", null, 37, "MP");
    await mk(c.id, "2035-03-13", "09:00", null, 0, "MP");
    const r = await todayBoard(at("11:00"));
    expect(r.rows.slice(0, 2).map((x) => x.id)).toEqual([b.id, a.id]);
    expect(r.rows.filter((x) => x.id === a.id)).toHaveLength(1);
    expect(r.rows.find((x) => x.id === c.id)?.state).toBe("notCome");
    expect(r.rows.find((x) => x.id === d.id)?.state).toBe("noId");
    expect(r.present).toBe(2);
    expect(r.late).toBe(1);
    expect(r.notCome).toBe(r.rows.filter((x) => x.state === "notCome").length);
    expect(r.outMissingYesterday).toBe(1);
  });

  it("does not count last night's shift as a missing OUT while it is still running", async () => {
    const shift = await prisma.shift.create({ data: { name: "Night 2035", start: "20:00", end: "05:00" } });
    const e = await makeEmployee({ deviceUserId: "35004" });
    await prisma.employee.update({ where: { id: e.id }, data: { shiftId: shift.id } });
    await prisma.attendanceDay.create({ data: { employeeId: e.id, date: "2035-04-17", inTime: new Date("2035-04-17T20:02:00"), status: "MP" } });
    expect((await todayBoard(new Date("2035-04-18T03:00:00"))).outMissingYesterday).toBe(0);
    expect((await todayBoard(new Date("2035-04-18T06:00:00"))).outMissingYesterday).toBe(1);
  });
});

describe("people on the machine who match no employee", () => {
  it("separates those who punched this week from old names nobody uses", async () => {
    await prisma.device.create({ data: { serial: "TODAY-1", enabled: true } });
    await makeEmployee({ deviceUserId: "35010" });
    const log = (pin: string, timestamp: string) => prisma.deviceLog.create({ data: { serial: "TODAY-1", pin, timestamp, status: "0", verify: "15" } });
    await log("35011", "2035-03-14 09:00:00");
    await log("35012", "2034-01-01 09:00:00");
    await log("35010", "2035-03-14 09:00:00");
    await prisma.deviceUser.create({ data: { serial: "TODAY-1", pin: "35013", name: "Old Name" } });
    const r = await unlinkedPeople(["TODAY-1"], at("11:00"));
    expect(r.recent.map((u) => u.pin)).toEqual(["35011"]);
    expect(r.older.map((u) => u.pin).sort()).toEqual(["35012", "35013"]);
  });
});
