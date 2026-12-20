import { describe, it, expect } from "vitest";
import { parseSheetDate, parseSheetTime } from "@/lib/excel/attendance";

describe("parseSheetDate", () => {
  it("reads an Excel date cell", () => expect(parseSheetDate(new Date(Date.UTC(2026, 11, 5)))).toBe("2026-12-05"));
  it.each(["2026-12-05", "05-12-2026", "05/12/2026"])("reads %s day first", (v) => expect(parseSheetDate(v)).toBe("2026-12-05"));
  it("refuses a day that does not exist", () => expect(parseSheetDate("31-02-2026")).toBeNull());
  it("refuses month-first dates", () => expect(parseSheetDate("12/31/2026")).toBeNull());
});

describe("parseSheetTime", () => {
  it("reads an Excel time cell", () => expect(parseSheetTime(new Date(Date.UTC(1899, 11, 30, 9, 5)))).toBe("09:05"));
  it.each([
    ["9:00", "09:00"],
    ["9:00 PM", "21:00"],
    ["12:15 AM", "00:15"],
    ["09:00:00", "09:00"],
    [9, "09:00"],
    [0.75, "18:00"],
    ["", ""],
  ] as const)("reads %s as %s", (v, want) => expect(parseSheetTime(v)).toBe(want));
  it("treats an empty cell as blank", () => expect(parseSheetTime(null)).toBe(""));
  it.each(["25:00", "abc"])("refuses %s", (v) => expect(parseSheetTime(v)).toBeNull());
});

// ---- Attendance sheet import (2036: no other test file uses it) ----
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { parseAttendanceSheet, applyAttendanceImport } from "@/lib/excel/attendance";
import { makeEmployee, ADMIN, HR } from "./helpers";

async function attendanceRows(lines: (string | number | Date)[][]) {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("Employees").addRow(["EmpCode", "Name"]);
  const ws = wb.addWorksheet("Attendance");
  ws.addRow(["EmpCode", "Date", "In", "Out"]);
  for (const l of lines) ws.addRow(l);
  const parsed = await parseAttendanceSheet(Buffer.from(await wb.xlsx.writeBuffer()));
  expect(parsed.errors).toEqual([]);
  return parsed.rows;
}
// A day shift made here, so the expectation does not hang on the test database's General shift.
async function dayShift() {
  return prisma.shift.upsert({ where: { name: "Day-import-test" }, update: {}, create: { name: "Day-import-test", start: "09:00", end: "17:30", breakMinutes: 30 } });
}
async function dayWorker() {
  const s = await dayShift();
  const e = await makeEmployee();
  await prisma.employee.update({ where: { id: e.id }, data: { shiftId: s.id } });
  return e;
}

describe("Attendance sheet import", () => {
  it("reads the sheet, skipping EXAMPLE and empty lines", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Attendance");
    ws.addRow(["EmpCode", "Date", "In", "Out"]);
    ws.addRow(["EXAMPLE-001", "05-12-2026", "09:00", "17:30"]);
    ws.addRow([]);
    ws.addRow(["LI001", new Date(Date.UTC(2036, 0, 5)), new Date(Date.UTC(1899, 11, 30, 9, 0)), "5:30 PM"]);
    ws.addRow(["LI002", "31-02-2036", "09:00", "17:00"]);
    const r = await parseAttendanceSheet(Buffer.from(await wb.xlsx.writeBuffer()));
    expect(r.present).toBe(true);
    expect(r.rows).toEqual([{ row: 4, empCode: "LI001", date: "2036-01-05", inT: "09:00", outT: "17:30" }]);
    expect(r.errors.map((e) => e.row)).toEqual([5]);
  });

  it("says when there is no Attendance sheet", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Employees").addRow(["EmpCode", "Name"]);
    const r = await parseAttendanceSheet(Buffer.from(await wb.xlsx.writeBuffer()));
    expect(r.present).toBe(false);
  });

  it("an admin line 09:00–17:30 makes a Present day with worked minutes after the break", async () => {
    const e = await dayWorker();
    const res = await applyAttendanceImport(await attendanceRows([[e.empCode, "05-01-2036", "09:00", "17:30"]]), ADMIN);
    expect(res).toEqual({ days: 1 });
    const d = await prisma.attendanceDay.findUniqueOrThrow({ where: { employeeId_date: { employeeId: e.id, date: "2036-01-05" } } });
    expect(d.status).toBe("P");
    expect(d.workedMinutes).toBe(8.5 * 60 - 30);
  });

  it("an HR line writes HR punches, not main ones", async () => {
    const s = await dayShift();
    const code = `HRA${Date.now()}`;
    const hr = await prisma.hrEmployee.create({ data: { empCode: code, name: "HR Att", shiftId: s.id } });
    const main = await makeEmployee({ empCode: code });
    expect(await applyAttendanceImport(await attendanceRows([[code, "16-01-2036", "09:00", "17:30"]]), HR)).toEqual({ days: 1 });
    expect(await prisma.hrPunch.count({ where: { hrEmployeeId: hr.id } })).toBe(2);
    expect(await prisma.punch.count({ where: { employeeId: main.id } })).toBe(0);
    expect((await prisma.hrAttendanceDay.findFirstOrThrow({ where: { hrEmployeeId: hr.id, date: "2036-01-16" } })).status).toBe("P");
  });

  it("a device punch on the same day survives", async () => {
    const e = await dayWorker();
    await prisma.punch.create({ data: { employeeId: e.id, timestamp: new Date("2036-01-07T13:00:00"), source: "DEVICE" } });
    await applyAttendanceImport(await attendanceRows([[e.empCode, "07-01-2036", "09:00", "17:30"]]), ADMIN);
    expect(await prisma.punch.count({ where: { employeeId: e.id, source: "DEVICE" } })).toBe(1);
    expect(await prisma.punch.count({ where: { employeeId: e.id, source: "MANUAL" } })).toBe(2);
  });

  it("a muster-roll override day is replaced", async () => {
    const e = await dayWorker();
    await prisma.attendanceDay.create({ data: { employeeId: e.id, date: "2036-01-08", status: "A", manualOverride: true } });
    await applyAttendanceImport(await attendanceRows([[e.empCode, "08-01-2036", "09:00", "17:30"]]), ADMIN);
    const d = await prisma.attendanceDay.findUniqueOrThrow({ where: { employeeId_date: { employeeId: e.id, date: "2036-01-08" } } });
    expect(d.status).toBe("P");
    expect(d.manualOverride).toBe(false);
  });

  it("a night shift 20:00–04:30 is accepted, the out punch landing the next morning", async () => {
    const s = await prisma.shift.upsert({ where: { name: "Night-import-test" }, update: {}, create: { name: "Night-import-test", start: "20:00", end: "04:30" } });
    const e = await makeEmployee();
    await prisma.employee.update({ where: { id: e.id }, data: { shiftId: s.id } });
    expect(await applyAttendanceImport(await attendanceRows([[e.empCode, "09-01-2036", "20:00", "04:30"]]), ADMIN)).toEqual({ days: 1 });
    const punches = await prisma.punch.findMany({ where: { employeeId: e.id }, orderBy: { timestamp: "asc" } });
    expect(punches.map((p) => p.timestamp.getDate())).toEqual([9, 10]);
  });

  it("unknown code, duplicate, out-before-in and locked month are refused, and nothing is written", async () => {
    const e = await dayWorker();
    const good = await dayWorker();
    // Locked only for this test: a LOCKED run left behind shows up in other files' "later closed months".
    const run = await prisma.payrollRun.upsert({ where: { year_month: { year: 2036, month: 3 } }, update: { status: "LOCKED" }, create: { year: 2036, month: 3, status: "LOCKED" } });
    const res = await applyAttendanceImport(
      await attendanceRows([
        ["NOPE-999", "10-01-2036", "09:00", "17:30"],
        [e.empCode, "11-01-2036", "09:00", "17:30"],
        [e.empCode, "11-01-2036", "09:00", "17:00"],
        [e.empCode, "12-01-2036", "17:00", "09:00"],
        [e.empCode, "05-03-2036", "09:00", "17:30"],
        [good.empCode, "13-01-2036", "09:00", "17:30"],
      ]),
      ADMIN,
    ).finally(() => prisma.payrollRun.delete({ where: { id: run.id } }));
    expect(res.days).toBeUndefined();
    expect(res.errors).toEqual([
      { row: 2, message: "No employee with code NOPE-999" },
      { row: 4, message: `${e.empCode} on 2036-01-11 appears twice (also row 3)` },
      { row: 5, message: "Out time must be after in time" },
      { row: 6, message: "2036-03 is locked" },
    ]);
    expect(await prisma.punch.count({ where: { employeeId: { in: [e.id, good.id] } } })).toBe(0);
  });

  it("admin cannot import an HR-only code", async () => {
    const code = `HRONLY${Date.now()}`;
    await prisma.hrEmployee.create({ data: { empCode: code, name: "HR Only" } });
    const res = await applyAttendanceImport(await attendanceRows([[code, "14-01-2036", "09:00", "17:30"]]), ADMIN);
    expect(res.errors).toEqual([{ row: 2, message: `No employee with code ${code}` }]);
  });

  it("HR cannot import a main-register-only code", async () => {
    const e = await makeEmployee({ pfEsiCovered: true });
    const res = await applyAttendanceImport(await attendanceRows([[e.empCode, "15-01-2036", "09:00", "17:30"]]), HR);
    expect(res.errors).toEqual([{ row: 2, message: `No employee with code ${e.empCode}` }]);
  });
});

// ---- One upload: both sheets ----
import { importWorkbook } from "@/lib/excel/importFile";
import { buildEmployeeWorkbook } from "@/lib/excel/employees";

describe("importWorkbook", () => {
  it("the unchanged template says nothing to import", async () => {
    const res = await importWorkbook(await buildEmployeeWorkbook([], { example: true }), ADMIN);
    expect(res).toEqual({ errors: [{ row: 0, message: "Nothing to import: the file has only the example rows or is empty." }] });
  });

  it("a new employee and their attendance in one file", async () => {
    const code = `NEW-${Date.now()}`;
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Employees").addRows([["EmpCode", "Name"], [code, "New Joiner"]]);
    wb.addWorksheet("Attendance").addRows([["EmpCode", "Date", "In", "Out"], [code, "05-02-2036", "09:00", "17:00"]]);
    const res = await importWorkbook(Buffer.from(await wb.xlsx.writeBuffer()), ADMIN);
    expect(res.errors).toBeUndefined();
    expect(res.ok).toMatch(/1 new/);
    expect(res.ok).toMatch(/1 attendance day\b/);
    const e = await prisma.employee.findUniqueOrThrow({ where: { empCode: code } });
    expect(await prisma.punch.count({ where: { employeeId: e.id, source: "MANUAL" } })).toBe(2);
  });

  it("errors from both sheets come back tagged with their sheet", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Employees").addRows([["EmpCode", "Name", "OT Rate"], ["BAD-1", "Bad Rate", "abc"]]);
    wb.addWorksheet("Attendance").addRows([["EmpCode", "Date", "In", "Out"], ["BAD-1", "05-02-2036", "25:00", "17:00"]]);
    const res = await importWorkbook(Buffer.from(await wb.xlsx.writeBuffer()), ADMIN);
    expect(res.errors?.map((e) => [e.sheet, e.row])).toEqual([["Employees", 2], ["Attendance", 2]]);
    expect(await prisma.employee.count({ where: { empCode: "BAD-1" } })).toBe(0);
  });

  it("an unknown attendance code stops the upload before the employees are saved", async () => {
    const code = `SAVED-${Date.now()}`;
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Employees").addRows([["EmpCode", "Name"], [code, "Saved Anyway"]]);
    wb.addWorksheet("Attendance").addRows([["EmpCode", "Date", "In", "Out"], ["NOBODY-1", "05-02-2036", "09:00", "17:00"]]);
    const res = await importWorkbook(Buffer.from(await wb.xlsx.writeBuffer()), ADMIN);
    expect(res.errors).toEqual([{ row: 2, message: "No employee with code NOBODY-1", sheet: "Attendance" }]);
    expect(await prisma.employee.count({ where: { empCode: code } })).toBe(0);
  });
});

describe("importWorkbook: review fixes", () => {
  it("a locked-month attendance line stops the whole upload before any employee is saved", async () => {
    const code = `LOCKEMP-${Date.now()}`;
    const run = await prisma.payrollRun.upsert({ where: { year_month: { year: 2036, month: 4 } }, update: { status: "LOCKED" }, create: { year: 2036, month: 4, status: "LOCKED" } });
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Employees").addRows([["EmpCode", "Name"], [code, "Not Yet"]]);
    wb.addWorksheet("Attendance").addRows([["EmpCode", "Date", "In", "Out"], [code, "07-04-2036", "09:00", "17:00"]]);
    const res = await importWorkbook(Buffer.from(await wb.xlsx.writeBuffer()), ADMIN).finally(() => prisma.payrollRun.delete({ where: { id: run.id } }));
    expect(res.errors).toEqual([{ row: 2, message: "2036-04 is locked", sheet: "Attendance" }]);
    expect(await prisma.employee.count({ where: { empCode: code } })).toBe(0);
  });

  it("a new person's shift from the Employees sheet decides the night-shift check", async () => {
    await prisma.shift.upsert({ where: { name: "Night-import-test" }, update: {}, create: { name: "Night-import-test", start: "20:00", end: "04:30" } });
    const code = `NIGHTNEW-${Date.now()}`;
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Employees").addRows([["EmpCode", "Name", "Shift"], [code, "Night New", "Night-import-test"]]);
    wb.addWorksheet("Attendance").addRows([["EmpCode", "Date", "In", "Out"], [code, "08-04-2036", "20:00", "04:30"]]);
    const res = await importWorkbook(Buffer.from(await wb.xlsx.writeBuffer()), ADMIN);
    expect(res.errors).toBeUndefined();
  });

  it("says how many employees were saved, so the action can audit them", async () => {
    const code = `AUD-${Date.now()}`;
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Employees").addRows([["EmpCode", "Name"], [code, "Audited"]]);
    const res = await importWorkbook(Buffer.from(await wb.xlsx.writeBuffer()), ADMIN);
    expect(res.employeesSaved).toEqual({ created: 1, updated: 0 });
  });
});
