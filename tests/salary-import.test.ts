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
    expect(e.salaries[0].effectiveFrom.getFullYear()).toBe(2031);
    expect(e.salaries[0].effectiveFrom.getMonth()).toBe(5);
    expect(e.salaries[0].effectiveFrom.getDate()).toBe(1);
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
    expect(e.salaries[0].effectiveFrom.getMonth()).toBe(6);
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
    expect(e.salaries[0].effectiveFrom.getMonth()).toBe(8);
    expect(e.salaries[0].basic).toBe(11500);
    expect(e.salaries[0].otRatePerHour).toBe(60);
  });
});
