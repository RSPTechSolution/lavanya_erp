import { describe, it, expect } from "vitest";
// Hindi and Punjabi names fill themselves, follow the English while untouched, and a typed one is never replaced.
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { nameFieldsFor, fillMissingNames } from "@/lib/names/fill";
import { transliterate } from "@/lib/names/transliterate";
import { generateHrEmployees } from "@/lib/hr/generate";
import { parseEmployeeWorkbook } from "@/lib/excel/employees";
import { applyEmployeeImport } from "@/lib/excel/applyImport";
import { ADMIN, HR } from "./helpers";

const tag = () => `NF${Date.now()}${Math.floor(Math.random() * 1000)}`;

describe("nameFieldsFor", () => {
  it("fills a new person's names from the English", () => {
    expect(nameFieldsFor(null, { name: "SHANKAR PRASAD", fatherName: null }, {})).toEqual({
      nameHi: "शंकर प्रसाद", namePa: "ਸ਼ੰਕਰ ਪ੍ਰਸਾਦ", fatherNameHi: null, fatherNamePa: null,
    });
  });

  it("keeps a typed Hindi name, also when the English name changes", () => {
    const typed = "शंकर प्रशाद";
    expect(nameFieldsFor(null, { name: "SHANKAR PRASAD", fatherName: null }, { nameHi: typed }).nameHi).toBe(typed);
    const prev = { name: "SHANKAR PRASAD", fatherName: null };
    expect(nameFieldsFor(prev, { name: "SHANKAR PRASAD YADAV", fatherName: null }, { nameHi: typed }).nameHi).toBe(typed);
  });

  it("lets a name the app filled follow the English when it changes", () => {
    const prev = { name: "RAM KUMAR", fatherName: "MOHAN" };
    const out = nameFieldsFor(prev, { name: "RAM KUMAR SINGH", fatherName: "MOHAN LAL" }, {
      nameHi: transliterate("RAM KUMAR", "hi"), namePa: transliterate("RAM KUMAR", "pa"),
      fatherNameHi: transliterate("MOHAN", "hi"), fatherNamePa: transliterate("MOHAN", "pa"),
    });
    expect(out).toEqual({ nameHi: "राम कुमार सिंह", namePa: "ਰਾਮ ਕੁਮਾਰ ਸਿੰਘ", fatherNameHi: "मोहन लाल", fatherNamePa: "ਮੋਹਨ ਲਾਲ" });
  });

  it("leaves the father's names empty without an English one, unless typed", () => {
    expect(nameFieldsFor(null, { name: "RAM", fatherName: null }, {})).toMatchObject({ fatherNameHi: null, fatherNamePa: null });
    expect(nameFieldsFor(null, { name: "RAM", fatherName: null }, { fatherNameHi: "मोहन" })).toMatchObject({ fatherNameHi: "मोहन", fatherNamePa: null });
  });

  it("treats a blank value as not typed", () => {
    expect(nameFieldsFor(null, { name: "RAM", fatherName: null }, { nameHi: "  " }).nameHi).toBe("राम");
  });
});

describe("fillMissingNames", () => {
  it("fills empty Admin names only, leaving a typed one", async () => {
    await prisma.employee.updateMany({ data: { nameHi: "x", namePa: "x", fatherNameHi: "x", fatherNamePa: "x" } }); // everyone else counts as filled
    const t = tag();
    const empty = await prisma.employee.create({ data: { empCode: `${t}a`, name: "DEEPAK", nameHi: "x", namePa: "x" } });
    await prisma.employee.update({ where: { id: empty.id }, data: { nameHi: null, namePa: null } });
    const typed = await prisma.employee.create({ data: { empCode: `${t}b`, name: "DEEPAK", nameHi: "दीपक जी", namePa: "ਦੀਪਕ ਜੀ" } });
    const hrBefore = await prisma.hrEmployee.create({ data: { empCode: `${t}h`, name: "MOHAN" } });

    expect(await fillMissingNames("ADMIN")).toBe(1);
    expect(await prisma.employee.findUniqueOrThrow({ where: { id: empty.id } })).toMatchObject({ nameHi: "दीपक", namePa: "ਦੀਪਕ" });
    expect(await prisma.employee.findUniqueOrThrow({ where: { id: typed.id } })).toMatchObject({ nameHi: "दीपक जी", namePa: "ਦੀਪਕ ਜੀ" });
    expect((await prisma.hrEmployee.findUniqueOrThrow({ where: { id: hrBefore.id } })).nameHi).toBeNull();
  });

  it("on the HR side touches only HR's copies", async () => {
    await prisma.hrEmployee.updateMany({ data: { nameHi: "x", namePa: "x", fatherNameHi: "x", fatherNamePa: "x" } });
    const t = tag();
    const hr = await prisma.hrEmployee.create({ data: { empCode: `${t}h`, name: "MOHAN", fatherName: "RAM" } });
    const admin = await prisma.employee.create({ data: { empCode: `${t}a`, name: "MOHAN" } });
    expect(await fillMissingNames("HR")).toBe(1);
    expect(await prisma.hrEmployee.findUniqueOrThrow({ where: { id: hr.id } })).toMatchObject({ nameHi: "मोहन", fatherNameHi: "राम" });
    expect((await prisma.employee.findUniqueOrThrow({ where: { id: admin.id } })).nameHi).toBeNull();
  });
});

describe("HR copies and Excel import", () => {
  it("gives the HR copy the admin's typed Hindi name", async () => {
    const t = tag();
    await prisma.employee.create({ data: { empCode: t, name: "SUKHDEV", nameHi: "सुखदेव जी", pfEsiCovered: true } });
    await generateHrEmployees(HR.id);
    expect(await prisma.hrEmployee.findUniqueOrThrow({ where: { empCode: t } })).toMatchObject({ nameHi: "सुखदेव जी", namePa: "ਸੁਖਦੇਵ" });
  });

  it("fills the names of a new person brought in by Excel", async () => {
    const t = tag();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Employees");
    ws.addRow(["EmpCode", "Name", "FatherName"]);
    ws.addRow([t, "NEHA", "MOHAN"]);
    const { rows } = await parseEmployeeWorkbook(Buffer.from(await wb.xlsx.writeBuffer()));
    await applyEmployeeImport(rows, ADMIN);
    expect(await prisma.employee.findUniqueOrThrow({ where: { empCode: t } })).toMatchObject({ nameHi: "नेहा", fatherNameHi: "मोहन", fatherNamePa: "ਮੋਹਨ" });
  });
});
