import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { parseEmployeeWorkbook } from "@/lib/excel/employees";
import { applyEmployeeImport } from "@/lib/excel/applyImport";
import { ADMIN, HR } from "./helpers";

async function rowsOf(headers: string[], data: (string | number)[][]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Employees");
  ws.addRow(headers);
  for (const r of data) ws.addRow(r);
  const { rows, errors } = await parseEmployeeWorkbook(Buffer.from(await wb.xlsx.writeBuffer()));
  expect(errors).toEqual([]);
  return rows;
}
const H = ["EmpCode", "Name", "Basic", "DA", "HRA", "Conveyance", "OtherAllowance", "OT Rate", "Salary From"];

describe("Salary From and OT Rate on import", () => {
  it("importing the same Salary From twice updates the structure", async () => {
    const code = `SAL${Date.now()}`;
    await applyEmployeeImport(await rowsOf(H, [[code, "Salary Twice", 10000, 0, 1000, 800, 0, 80, "2031-06"]]), ADMIN);
    await applyEmployeeImport(await rowsOf(H, [[code, "Salary Twice", 12000, 0, 1000, 800, 0, "", "2031-06"]]), ADMIN);
    const e = await prisma.employee.findUniqueOrThrow({ where: { empCode: code }, include: { salaries: true } });
    expect(e.salaries).toHaveLength(1);
    expect(e.salaries[0].effectiveFrom.toISOString().slice(0, 10)).toBe("2031-06-01");
    expect(e.salaries[0].basic).toBe(12000);
    expect(e.salaries[0].otRatePerHour).toBe(80); // empty OT Rate keeps the rate
  });

  it("an OT rate alone sets the rate and carries the figures over", async () => {
    const code = `OTR${Date.now()}`;
    await applyEmployeeImport(await rowsOf(H, [[code, "OT Only", 10000, 0, 1000, 800, 0, 70, "2031-06"]]), ADMIN);
    await applyEmployeeImport(await rowsOf(["EmpCode", "Name", "OT Rate", "Salary From"], [[code, "OT Only", 95, "2031-07"]]), ADMIN);
    const e = await prisma.employee.findUniqueOrThrow({ where: { empCode: code }, include: { salaries: { orderBy: { effectiveFrom: "desc" } } } });
    expect(e.salaries).toHaveLength(2);
    expect(e.salaries[0].otRatePerHour).toBe(95);
    expect(e.salaries[0].basic).toBe(10000);
    expect(e.salaries[0].effectiveFrom.toISOString().slice(0, 10)).toBe("2031-07-01");
  });

  it("an unchanged row adds no structure", async () => {
    const code = `SAME${Date.now()}`;
    const r = [code, "Same Pay", 10000, 0, 1000, 800, 0, 70, "2031-06"];
    await applyEmployeeImport(await rowsOf(H, [r]), ADMIN);
    await applyEmployeeImport(await rowsOf(H, [[...r.slice(0, 8), "2031-08"]]), ADMIN);
    const e = await prisma.employee.findUniqueOrThrow({ where: { empCode: code }, include: { salaries: true } });
    expect(e.salaries).toHaveLength(1);
  });

  it("HR import honours Salary From and OT Rate", async () => {
    const code = `HRSAL${Date.now()}`;
    await applyEmployeeImport(await rowsOf(H, [[code, "HR Salary", 11000, 0, 1100, 800, 0, 60, "2031-09"]]), HR);
    await applyEmployeeImport(await rowsOf(H, [[code, "HR Salary", 11500, 0, 1100, 800, 0, "", "2031-09"]]), HR);
    const e = await prisma.hrEmployee.findUniqueOrThrow({ where: { empCode: code }, include: { salaries: true } });
    expect(e.salaries).toHaveLength(1);
    expect(e.salaries[0].effectiveFrom.toISOString().slice(0, 10)).toBe("2031-09-01");
    expect(e.salaries[0].basic).toBe(11500);
    expect(e.salaries[0].otRatePerHour).toBe(60);
  });
});

describe("review fixes: missing columns and salary dates", () => {
  it("a file without a column leaves that field alone on existing employees", async () => {
    const code = `KEEP${Date.now()}`;
    const s = await prisma.shift.upsert({ where: { name: "Keep-shift-test" }, update: {}, create: { name: "Keep-shift-test", start: "08:00", end: "16:00" } });
    await prisma.employee.create({ data: { empCode: code, name: "Keep Me", mobile: "9876500000", ifsc: "PUNB0123400", deviceUserId: "KEEP-PIN-1", shiftId: s.id, pfEsiCovered: false, pfApplicable: false, esiApplicable: false } });
    await applyEmployeeImport(await rowsOf(["EmpCode", "Name", "Basic"], [[code, "Keep Me Renamed", 9000]]), ADMIN);
    const e = await prisma.employee.findUniqueOrThrow({ where: { empCode: code } });
    expect(e.name).toBe("Keep Me Renamed");
    expect([e.mobile, e.ifsc, e.deviceUserId, e.shiftId]).toEqual(["9876500000", "PUNB0123400", "KEEP-PIN-1", s.id]);
    expect([e.pfEsiCovered, e.pfApplicable, e.esiApplicable]).toEqual([false, false, false]);
  });

  it("an import for the month of a salary saved on the employee page updates it", async () => {
    const code = `FORM${Date.now()}`;
    const e = await prisma.employee.create({ data: { empCode: code, name: "Form Salary" } });
    // The employee page stores the date input "2031-10-01" as new Date("2031-10-01").
    await prisma.salaryStructure.create({ data: { employeeId: e.id, effectiveFrom: new Date("2031-10-01"), basic: 12000 } });
    await applyEmployeeImport(await rowsOf(H, [[code, "Form Salary", 13000, 0, 0, 0, 0, "", "2031-10"]]), ADMIN);
    const ss = await prisma.salaryStructure.findMany({ where: { employeeId: e.id } });
    expect(ss).toHaveLength(1);
    expect(ss[0].basic).toBe(13000);
    expect(ss[0].effectiveFrom.toISOString().slice(0, 10)).toBe("2031-10-01");
  });

  it("an imported Salary From is stored like the employee page stores it", async () => {
    const code = `UTC${Date.now()}`;
    await applyEmployeeImport(await rowsOf(H, [[code, "Utc Date", 10000, 0, 0, 0, 0, "", "2031-11"]]), ADMIN);
    const e = await prisma.employee.findUniqueOrThrow({ where: { empCode: code }, include: { salaries: true } });
    expect(e.salaries[0].effectiveFrom.getTime()).toBe(new Date("2031-11-01").getTime());
  });
});
