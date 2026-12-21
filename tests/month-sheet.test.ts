import { describe, it, expect, beforeAll } from "vitest";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { buildMonthSheet, buildSampleSheet, importMonthSheet } from "@/lib/excel/monthSheet";
import { parseSheetTime } from "@/lib/excel/attendance";
import { fmtTime } from "@/lib/format";
import { makeEmployee, ADMIN, HR } from "./helpers";

// Year 2041 is used only here.
const TODAY = "2041-12-31";
const load = async (b: Buffer) => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(b as unknown as ArrayBuffer); return wb; };
type Edit = (ws: ExcelJS.Worksheet, cell: (code: string, kind: "IN" | "OUT", day: number) => ExcelJS.Cell) => void;

/** Download the month's sheet, type into it as a person would, and upload it. */
async function fill(month: number, edit: Edit, user: typeof ADMIN | typeof HR = ADMIN) {
  const wb = await load(await buildMonthSheet(user, 2041, month, "en"));
  const ws = wb.worksheets[0];
  const cell = (code: string, kind: "IN" | "OUT", day: number) => {
    for (let r = 3; r <= ws.rowCount; r++) if (ws.getRow(r).getCell(1).value === code && ws.getRow(r).getCell(3).value === kind) return ws.getRow(r).getCell(3 + day);
    throw new Error(`no ${kind} row for ${code}`);
  };
  edit(ws, cell);
  return importMonthSheet(Buffer.from(await wb.xlsx.writeBuffer()), user, TODAY);
}

let a: { id: number; empCode: string }, b: { id: number; empCode: string }, night: { id: number; empCode: string };
beforeAll(async () => {
  await prisma.employee.updateMany({ data: { active: false } });
  const day = await prisma.shift.upsert({ where: { name: "Day-month-test" }, update: {}, create: { name: "Day-month-test", start: "09:00", end: "17:30", breakMinutes: 30 } });
  const nt = await prisma.shift.upsert({ where: { name: "Night-month-test" }, update: {}, create: { name: "Night-month-test", start: "21:00", end: "06:00" } });
  a = await makeEmployee({ name: "Month A" }); b = await makeEmployee({ name: "Month B" }); night = await makeEmployee({ name: "Month Night" });
  await prisma.employee.updateMany({ where: { id: { in: [a.id, b.id] } }, data: { shiftId: day.id } });
  await prisma.employee.update({ where: { id: night.id }, data: { shiftId: nt.id } });
});
const dayOf = (employeeId: number, date: string) => prisma.attendanceDay.findUnique({ where: { employeeId_date: { employeeId, date } } });

describe("month sheet", () => {
  it("lists every worker with an IN and an OUT line and a column for each day", async () => {
    const ws = (await load(await buildMonthSheet(ADMIN, 2041, 2, "en"))).worksheets[0];
    expect(ws.getCell("B1").value).toBe("02-2041");
    expect((ws.getRow(2).values as unknown[]).slice(1)).toEqual(["EmpCode", "Name", "IN/OUT", ...Array.from({ length: 28 }, (_, i) => String(i + 1).padStart(2, "0"))]);
    expect([3, 4].map((r) => [1, 2, 3].map((c) => ws.getRow(r).getCell(c).value))).toEqual([[a.empCode, "MONTH A", "IN"], [a.empCode, "MONTH A", "OUT"]]);
    expect(ws.getColumn(4).numFmt).toBe("@"); // typed times stay as typed
  });

  it("saves the typed times and leaves empty cells alone", async () => {
    const res = await fill(1, (_, c) => {
      c(a.empCode, "IN", 7).value = "9:02"; c(a.empCode, "OUT", 7).value = "17:31";
      c(b.empCode, "IN", 8).value = "9.05"; c(b.empCode, "OUT", 8).value = "5:36 PM";
      c(night.empCode, "IN", 9).value = "21:00"; c(night.empCode, "OUT", 9).value = "06:00";
    });
    expect(res.errors).toBeUndefined();
    expect(res).toMatchObject({ month: "2041-01", days: 3, people: 3 });
    const d = (await dayOf(a.id, "2041-01-07"))!;
    expect([fmtTime(d.inTime!), fmtTime(d.outTime!), d.status, d.workedMinutes]).toEqual(["09:02", "17:31", "P", 479]);
    const e = (await dayOf(b.id, "2041-01-08"))!;
    expect([fmtTime(e.inTime!), fmtTime(e.outTime!)]).toEqual(["09:05", "17:36"]);
    expect((await dayOf(night.id, "2041-01-09"))!.outTime).toEqual(new Date("2041-01-10T06:00:00"));
    expect(await prisma.attendanceDay.count({ where: { employeeId: { in: [a.id, b.id, night.id] }, date: { startsWith: "2041-01" } } })).toBe(3);
  });

  it("comes back filled in; uploading it unchanged changes nothing", async () => {
    const before = await prisma.punch.findMany({ where: { employeeId: a.id }, orderBy: { id: "asc" } });
    const res = await fill(1, (_, c) => expect([c(a.empCode, "IN", 7).value, c(a.empCode, "OUT", 7).value]).toEqual(["09:02", "17:31"]));
    expect(res).toMatchObject({ days: 0 });
    expect(await prisma.punch.findMany({ where: { employeeId: a.id }, orderBy: { id: "asc" } })).toEqual(before);
  });

  it("an emptied cell never deletes a time, and a corrected IN keeps the OUT", async () => {
    await fill(1, (_, c) => { c(a.empCode, "IN", 7).value = "09:10"; c(a.empCode, "OUT", 7).value = null; });
    const d = (await dayOf(a.id, "2041-01-07"))!;
    expect([fmtTime(d.inTime!), fmtTime(d.outTime!)]).toEqual(["09:10", "17:31"]);
  });

  it("machine punches are not turned into typed ones by an unchanged upload", async () => {
    await prisma.punch.createMany({ data: ["09:02:37", "17:31:12"].map((t) => ({ employeeId: a.id, timestamp: new Date(`2041-03-05T${t}`), source: "DEVICE" as const })) });
    const { rebuildDays } = await import("@/lib/attendance/rebuild");
    await rebuildDays(a.id, "2041-03-05", "2041-03-05");
    await fill(3, (_, c) => { c(a.empCode, "IN", 6).value = "09:00"; c(a.empCode, "OUT", 6).value = "17:30"; });
    expect(await prisma.punch.count({ where: { employeeId: a.id, forDate: "2041-03-05" } })).toBe(0);
  });

  it("replaces a day that had only a status", async () => {
    await prisma.attendanceDay.create({ data: { employeeId: b.id, date: "2041-04-03", status: "P", manualOverride: true } });
    await fill(4, (_, c) => { c(b.empCode, "IN", 3).value = "09:00"; c(b.empCode, "OUT", 3).value = "13:30"; });
    const d = (await dayOf(b.id, "2041-04-03"))!;
    expect([d.status, d.manualOverride, fmtTime(d.outTime!)]).toEqual(["HD", false, "13:30"]);
  });

  it("names every problem and saves nothing", async () => {
    const res = await fill(5, (ws, c) => {
      c(a.empCode, "IN", 2).value = "09:00"; c(a.empCode, "OUT", 2).value = "17:30"; // a good day, still not saved
      c(a.empCode, "IN", 3).value = "abc";
      c(b.empCode, "IN", 4).value = "17:30"; c(b.empCode, "OUT", 4).value = "09:00";
      ws.addRow(["NOBODY-9", "X", "IN", "09:00"]);
      ws.addRow([a.empCode, "X", "IN", "09:00"]);
    });
    const all = res.errors!.map((e) => e.message).join("\n");
    expect(all).toMatch(/day 03.*abc/);
    expect(all).toMatch(/day 04.*Out time must be after in time/);
    expect(all).toMatch(/No employee with code NOBODY-9/);
    expect(all).toMatch(/appears twice/);
    expect(await dayOf(a.id, "2041-05-02")).toBeNull();
  });

  it("refuses a locked month, a future day and a file that is not this sheet", async () => {
    const run = await prisma.payrollRun.create({ data: { year: 2041, month: 6, status: "LOCKED" } });
    const type: Edit = (_, c) => { c(a.empCode, "IN", 3).value = "09:00"; };
    expect((await fill(6, type)).errors![0].message).toMatch(/June 2041 is locked/);
    await prisma.payrollRun.delete({ where: { id: run.id } });
    const wb = await load(await buildMonthSheet(ADMIN, 2041, 7, "en"));
    wb.worksheets[0].getRow(3).getCell(3 + 20).value = "09:00";
    expect((await importMonthSheet(Buffer.from(await wb.xlsx.writeBuffer()), ADMIN, "2041-07-10")).errors![0].message).toMatch(/day 20.*not come yet/);
    expect((await importMonthSheet(Buffer.from("no"), ADMIN, TODAY)).errors![0].message).toMatch(/not a readable/);
    const other = new ExcelJS.Workbook(); other.addWorksheet("Sheet1").addRow(["x"]);
    expect((await importMonthSheet(Buffer.from(await other.xlsx.writeBuffer()), ADMIN, TODAY)).errors![0].message).toMatch(/Download the sheet/);
  });

  it("HR's upload goes to HR's register only", async () => {
    const h = await prisma.hrEmployee.create({ data: { empCode: `HM${Date.now()}`, name: "Hr Month" } });
    const res = await fill(8, (_, c) => { c(h.empCode, "IN", 5).value = "09:00"; c(h.empCode, "OUT", 5).value = "17:30"; }, HR);
    expect(res.errors).toBeUndefined();
    expect(await prisma.hrAttendanceDay.count({ where: { hrEmployeeId: h.id, date: "2041-08-05" } })).toBe(1);
    expect(await prisma.attendanceDay.count({ where: { date: "2041-08-05" } })).toBe(0);
    await prisma.hrEmployee.delete({ where: { id: h.id } });
  });

  it("the sample shows filled lines, and its example workers are never imported", async () => {
    const buf = await buildSampleSheet(2041, 9, "en");
    const ws = (await load(buf)).worksheets[0];
    expect(ws.getRow(3).getCell(1).value).toBe("EXAMPLE-001");
    expect([3, 4].map((r) => ws.getRow(r).getCell(5).value)).toEqual(["09:02", "17:32"]);
    expect(ws.getRow(3).getCell(4).value).toBeNull(); // 1 September 2041 is a Sunday
    expect(await importMonthSheet(buf, ADMIN, TODAY)).toEqual({ month: "2041-09", days: 0, people: 0 });
  });

  it("reads 9.05 typed as text as five past nine", () => {
    expect(parseSheetTime("9.05")).toBe("09:05");
    expect(parseSheetTime("9.75")).toBeNull();
  });
});
