import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { parseMusterRollPdf } from "@/lib/hr/musterPdf";
import { importHrMusterPdf, randomShiftTimes } from "@/lib/hr/importPdfAttendance";
import { getHrAttendanceDays } from "@/lib/hr/attendance";
import { summarizeMonth } from "@/lib/attendance/summary";
import { ADMIN, HR, makeEmployee } from "./helpers";

const NOV_PDF = fs.readFileSync(path.join(process.cwd(), "NOV 26.pdf"));

beforeEach(async () => {
  await prisma.hrAttendanceDay.deleteMany();
  await prisma.hrPunch.deleteMany();
  await prisma.hrPayrollRun.deleteMany();
  await prisma.hrEmployee.deleteMany();
  await prisma.attendanceDay.deleteMany({ where: { date: { startsWith: "2026-11" } } });
});

describe("parseMusterRollPdf", () => {
  it("parses NOV 26.pdf period and all 70 employee rows cleanly", async () => {
    const res = await parseMusterRollPdf(NOV_PDF);
    expect(res.errors).toEqual([]);
    expect(res.year).toBe(2026);
    expect(res.month).toBe(11);
    expect(res.fromDate).toBe("2026-11-01");
    expect(res.toDate).toBe("2026-11-30");
    expect(res.rows).toHaveLength(70);
    expect(res.rows[0]).toMatchObject({ srNo: 1, empCode: "LI001", name: "SHANKAR PRASAD", dw: 18, hld: 7, cl: 0, el: 1, total: 26 });
    expect(res.rows[4]).toMatchObject({ srNo: 5, empCode: "LI011", name: "LAXMAN NONIA", dw: 16, hld: 6, cl: 1, el: 1, total: 24 });
    expect(res.rows[5]).toMatchObject({ srNo: 6, empCode: "LI012", name: "JAMEEL KHAN", dw: 0, hld: 0, cl: 0, el: 0, total: 0 });
    expect(res.rows[69]).toMatchObject({ srNo: 70, empCode: "LI203", name: "KAMLJEET SINGH", dw: 22, hld: 7, cl: 0, el: 1, total: 30 });
  });

  it("rejects non-PDF buffers", async () => {
    const res = await parseMusterRollPdf(Buffer.from("not a pdf"));
    expect(res.errors.length).toBeGreaterThan(0);
  });
});

describe("randomShiftTimes", () => {
  it("generates IN within grace and OUT after shift end with zero OT even when otAllowed is true", () => {
    const shift = { start: "09:00", end: "17:00", fullDayHours: 8, halfDayHours: 4, graceMinutes: 15, otAllowed: true, otAfterHours: 8, breakMinutes: 0 };
    for (let i = 0; i < 30; i++) {
      const { inTime, outTime, workedMinutes } = randomShiftTimes("2026-11-02", shift);
      expect(inTime.getTime()).toBeGreaterThanOrEqual(new Date("2026-11-02T08:50:00").getTime());
      expect(inTime.getTime()).toBeLessThanOrEqual(new Date("2026-11-02T09:10:00").getTime());
      expect(outTime.getTime()).toBeGreaterThanOrEqual(new Date("2026-11-02T17:00:00").getTime());
      expect(outTime.getTime()).toBeLessThanOrEqual(new Date("2026-11-02T17:20:00").getTime());
      expect(workedMinutes).toBeLessThanOrEqual(480);
      expect(workedMinutes).toBeGreaterThanOrEqual(470);
    }
  });
});

describe("importHrMusterPdf", () => {
  it("allows Admin only and refuses HR", async () => {
    await expect(importHrMusterPdf(NOV_PDF, HR)).rejects.toThrow("Only an admin");
  });

  it("imports only HR employees, skips missing codes, aligns with Admin Present/Absent, and leaves Admin untouched", async () => {
    // Seed 2 main employees matching codes in NOV 26.pdf: LI001 (DW=18, HLD=7, CL=0, EL=1, TOTAL=26) and LI012 (0,0,0,0,0)
    const e1 = await makeEmployee({ empCode: "LI001", name: "SHANKAR PRASAD" });
    const e2 = await makeEmployee({ empCode: "LI012", name: "JAMEEL KHAN" });
    // Put 2 specific Present days and 1 explicit Absent day on Admin's main AttendanceDay for LI001
    await prisma.attendanceDay.createMany({
      data: [
        { employeeId: e1.id, date: "2026-11-02", status: "P", inTime: new Date("2026-11-02T09:00:00"), outTime: new Date("2026-11-02T17:00:00"), workedMinutes: 480 },
        { employeeId: e1.id, date: "2026-11-03", status: "P", inTime: new Date("2026-11-03T09:00:00"), outTime: new Date("2026-11-03T17:00:00"), workedMinutes: 480 },
        { employeeId: e1.id, date: "2026-11-04", status: "A" },
        // Also put a stray main Present day for LI012 (whose PDF TOTAL is 0) to verify HR shadows it with A
        { employeeId: e2.id, date: "2026-11-05", status: "P" },
      ],
    });

    const hr1 = await prisma.hrEmployee.create({ data: { sourceEmployeeId: e1.id, empCode: "LI001", name: "SHANKAR PRASAD" } });
    const hr2 = await prisma.hrEmployee.create({ data: { sourceEmployeeId: e2.id, empCode: "LI012", name: "JAMEEL KHAN" } });

    const res = await importHrMusterPdf(NOV_PDF, ADMIN);
    expect(res.errors).toBeUndefined();
    expect(res.month).toBe("2026-11");
    expect(res.people).toBe(2);
    expect(res.days).toBe(18);
    expect(res.skipped?.length).toBe(68);

    // Check HR days for LI001: 18 P, 1 L, 0 OT, 0 late, and Admin's 2 present dates were prioritized
    const d1 = await getHrAttendanceDays([hr1], { from: "2026-11-01", to: "2026-11-30" });
    expect(d1).toHaveLength(30);
    expect(d1.filter((d) => d.status === "P")).toHaveLength(18);
    expect(d1.filter((d) => d.status === "L")).toHaveLength(1);
    expect(d1.every((d) => d.otMinutes === 0 && d.lateMinutes === 0)).toBe(true);
    expect(d1.find((d) => d.date === "2026-11-02")?.status).toBe("P");
    expect(d1.find((d) => d.date === "2026-11-03")?.status).toBe("P");

    const sum1 = summarizeMonth({ year: 2026, month: 11, days: d1, holidays: new Set(), weeklyOff: 0, doj: null, dol: null });
    expect(sum1.present).toBe(18);
    expect(sum1.paidLeave).toBe(1);

    // Check HR days for LI012 (0/0/0/0/0): every day is Absent (0 paid days), even though main had P on 2026-11-05
    const d2 = await getHrAttendanceDays([hr2], { from: "2026-11-01", to: "2026-11-30" });
    expect(d2).toHaveLength(30);
    expect(d2.every((d) => d.status === "A")).toBe(true);
    const sum2 = summarizeMonth({ year: 2026, month: 11, days: d2, holidays: new Set(), weeklyOff: 0, doj: null, dol: null });
    expect(sum2.present + sum2.paidLeave + sum2.weeklyOffs + sum2.holidays).toBe(0);

    // Verify Admin's main AttendanceDay and Punch tables were NOT altered
    expect(await prisma.attendanceDay.count({ where: { employeeId: e1.id, date: { startsWith: "2026-11" } } })).toBe(3);
    expect(await prisma.punch.count({ where: { employeeId: { in: [e1.id, e2.id] } } })).toBe(0);
    expect((await prisma.attendanceDay.findUniqueOrThrow({ where: { employeeId_date: { employeeId: e2.id, date: "2026-11-05" } } })).status).toBe("P");

    // Clean up main test employees
    await prisma.employee.deleteMany({ where: { id: { in: [e1.id, e2.id] } } });
  });

  it("refuses import when HR month is locked", async () => {
    await prisma.hrPayrollRun.create({ data: { year: 2026, month: 11, status: "LOCKED" } });
    const res = await importHrMusterPdf(NOV_PDF, ADMIN);
    expect(res.errors?.[0].message).toMatch(/locked for HR/i);
  });
});
