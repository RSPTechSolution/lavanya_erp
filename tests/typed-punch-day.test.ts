import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import { rebuildDays } from "@/lib/attendance/rebuild";
import { rebuildHrDays } from "@/lib/hr/attendance";
import { makeEmployee } from "./helpers";

const hm = (d: Date | null | undefined) => (d ? `${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : null);

async function nightShift() {
  return prisma.shift.upsert({ where: { name: "Night-test" }, update: {}, create: { name: "Night-test", start: "21:00", end: "05:00", otAllowed: true } });
}

// Day hours typed for a night-shift person: 08:03 falls in the previous night's noon-to-noon window,
// so the typed punches must carry the day they were typed for.
describe("times typed for a day stay on that day", () => {
  it("main register: a night-shift person's typed day hours make that day, and leave the night before alone", async () => {
    const s = await nightShift();
    const e = await makeEmployee();
    await prisma.employee.update({ where: { id: e.id }, data: { shiftId: s.id } });
    await prisma.punch.createMany({ data: [
      { employeeId: e.id, timestamp: new Date("2033-03-08T20:50:00"), source: "DEVICE" },
      { employeeId: e.id, timestamp: new Date("2033-03-09T05:04:00"), source: "DEVICE" },
      { employeeId: e.id, timestamp: new Date("2033-03-09T20:47:00"), source: "DEVICE" },
      { employeeId: e.id, timestamp: new Date("2033-03-10T05:03:00"), source: "DEVICE" },
      { employeeId: e.id, timestamp: new Date("2033-03-09T08:03:00"), source: "MANUAL", forDate: "2033-03-09" },
      { employeeId: e.id, timestamp: new Date("2033-03-09T17:03:00"), source: "MANUAL", forDate: "2033-03-09" },
    ] });
    await rebuildDays(e.id, "2033-03-08", "2033-03-09");
    const days = await prisma.attendanceDay.findMany({ where: { employeeId: e.id }, orderBy: { date: "asc" } });
    expect(days.map((d) => [d.date, hm(d.inTime), hm(d.outTime)])).toEqual([
      ["2033-03-08", "8 20:50", "9 05:04"],
      ["2033-03-09", "9 08:03", "9 17:03"],
    ]);
  });

  it("HR register: the same rule", async () => {
    const s = await nightShift();
    const hr = await prisma.hrEmployee.create({ data: { empCode: `HRT${Date.now()}`, name: "Night HR", shiftId: s.id } });
    await prisma.hrPunch.createMany({ data: [
      { hrEmployeeId: hr.id, timestamp: new Date("2033-03-08T20:50:00"), source: "DEVICE" },
      { hrEmployeeId: hr.id, timestamp: new Date("2033-03-09T05:04:00"), source: "DEVICE" },
      { hrEmployeeId: hr.id, timestamp: new Date("2033-03-09T08:03:00"), source: "MANUAL", forDate: "2033-03-09" },
      { hrEmployeeId: hr.id, timestamp: new Date("2033-03-09T17:03:00"), source: "MANUAL", forDate: "2033-03-09" },
    ] });
    await rebuildHrDays(hr.id, "2033-03-08", "2033-03-09");
    const days = await prisma.hrAttendanceDay.findMany({ where: { hrEmployeeId: hr.id }, orderBy: { date: "asc" } });
    expect(days.map((d) => [d.date, hm(d.inTime), hm(d.outTime)])).toEqual([
      ["2033-03-08", "8 20:50", "9 05:04"],
      ["2033-03-09", "9 08:03", "9 17:03"],
    ]);
  });
});
