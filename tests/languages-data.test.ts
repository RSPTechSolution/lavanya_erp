import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { slipLangOf, userLangOf } from "@/i18n/server";
import { parseEmployeeWorkbook } from "@/lib/excel/employees";
import { applyEmployeeImport } from "@/lib/excel/applyImport";
import { generateHrEmployees } from "@/lib/hr/generate";
import { ADMIN, HR, makeEmployee } from "./helpers";

async function parse(headers: string[], data: (string | number)[][]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Employees");
  ws.addRow(headers);
  for (const r of data) ws.addRow(r);
  return parseEmployeeWorkbook(Buffer.from(await wb.xlsx.writeBuffer()));
}

describe("which language", () => {
  it("a slip uses the employee's language, else the company's slip default", () => {
    expect(slipLangOf({ slipLanguage: null }, { "slip.language": "pa" })).toBe("pa");
    expect(slipLangOf({ slipLanguage: "hi" }, { "slip.language": "pa" })).toBe("hi");
    expect(slipLangOf({ slipLanguage: "xx" }, {})).toBe("en");
  });

  it("a screen uses the user's language, else the company's screen default", () => {
    expect(userLangOf({ language: null }, { "ui.language": "hi" })).toBe("hi");
    expect(userLangOf({ language: "pa" }, { "ui.language": "hi" })).toBe("pa");
    expect(userLangOf({}, {})).toBe("en");
  });
});

describe("Slip Language on import", () => {
  it("import reads Slip Language and leaves it alone when the column is missing", async () => {
    const code = `LNG${Date.now()}`;
    const a = await parse(["EmpCode", "Name", "Slip Language"], [[code, "Slip Hindi", "HI"]]);
    expect(a.errors).toEqual([]);
    await applyEmployeeImport(a.rows, ADMIN);
    expect((await prisma.employee.findUniqueOrThrow({ where: { empCode: code } })).slipLanguage).toBe("hi");

    const b = await parse(["EmpCode", "Name"], [[code, "Slip Hindi"]]);
    await applyEmployeeImport(b.rows, ADMIN);
    expect((await prisma.employee.findUniqueOrThrow({ where: { empCode: code } })).slipLanguage).toBe("hi");
  });

  it("a blank Slip Language cell keeps the worker's current language", async () => {
    const code = `LNGB${Date.now()}`;
    await applyEmployeeImport((await parse(["EmpCode", "Name", "Slip Language"], [[code, "Slip Punjabi", "PA"]])).rows, ADMIN);
    const b = await parse(["EmpCode", "Name", "Slip Language", "Basic"], [[code, "Slip Punjabi", "", 15000]]);
    expect(b.errors).toEqual([]);
    await applyEmployeeImport(b.rows, ADMIN);
    expect((await prisma.employee.findUniqueOrThrow({ where: { empCode: code } })).slipLanguage).toBe("pa");
  });

  it("reads language names as well as codes", async () => {
    const { rows, errors } = await parse(["EmpCode", "Name", "Slip Language"], [["N1", "A", "Punjabi"], ["N2", "B", ""]]);
    expect(errors).toEqual([]);
    expect(rows.map((r) => r.employee.slipLanguage)).toEqual(["pa", null]);
  });

  it("a bad slip language is a row error", async () => {
    const { errors } = await parse(["EmpCode", "Name", "Slip Language"], [["BAD1", "Bad Lang", "French"]]);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain("Slip language must be EN, HI or PA");
  });
});

describe("Generate HR employees and slip language", () => {
  it("copies the slip language and fills empty ones on existing HR employees", async () => {
    await prisma.hrLoanRepayment.deleteMany();
    await prisma.hrPayslip.deleteMany();
    await prisma.hrPayrollRun.deleteMany();
    await prisma.hrLoan.deleteMany();
    await prisma.hrAttendanceDay.deleteMany();
    await prisma.hrPunch.deleteMany();
    await prisma.hrSalaryStructure.deleteMany();
    await prisma.hrEmployee.deleteMany();
    await prisma.employee.updateMany({ data: { pfEsiCovered: false } });

    const a = await makeEmployee({ empCode: `LG-A${Date.now()}`, pfEsiCovered: true });
    const b = await makeEmployee({ empCode: `LG-B${Date.now()}`, pfEsiCovered: true });
    // Generated before this change: no slip language on the HR copies.
    await generateHrEmployees(HR.id);
    await prisma.hrEmployee.update({ where: { sourceEmployeeId: b.id }, data: { slipLanguage: "en" } });

    await prisma.employee.update({ where: { id: a.id }, data: { slipLanguage: "pa" } });
    await prisma.employee.update({ where: { id: b.id }, data: { slipLanguage: "hi" } });
    const c = await makeEmployee({ empCode: `LG-C${Date.now()}`, pfEsiCovered: true });
    await prisma.employee.update({ where: { id: c.id }, data: { slipLanguage: "hi" } });

    await generateHrEmployees(HR.id);
    const hr = async (id: number) => (await prisma.hrEmployee.findUniqueOrThrow({ where: { sourceEmployeeId: id } })).slipLanguage;
    expect(await hr(a.id)).toBe("pa"); // empty → filled from the source
    expect(await hr(b.id)).toBe("en"); // HR's own choice kept
    expect(await hr(c.id)).toBe("hi"); // new HR copy gets it
  });
});
