import { describe, it, expect } from "vitest";
// Hindi and Punjabi names in the employee Excel: exported, imported, and never wiped by a sheet without them.
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { buildEmployeeWorkbook, parseEmployeeWorkbook } from "@/lib/excel/employees";
import { applyEmployeeImport } from "@/lib/excel/applyImport";
import { ADMIN } from "./helpers";

const COLS = ["Name (Hindi)", "Name (Punjabi)", "FatherName (Hindi)", "FatherName (Punjabi)"];
const code = () => `NX${Date.now()}${Math.floor(Math.random() * 1000)}`;

async function sheetOf(buf: Buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const ws = wb.getWorksheet("Employees")!;
  const head = (ws.getRow(1).values as unknown[]).slice(1).map(String);
  return { head, row: (n: number) => Object.fromEntries(head.map((h, i) => [h, ws.getRow(n).getCell(i + 1).value])) };
}
async function importRows(headers: string[], data: string[][]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Employees");
  ws.addRow(headers);
  for (const r of data) ws.addRow(r);
  const { rows, errors } = await parseEmployeeWorkbook(Buffer.from(await wb.xlsx.writeBuffer()));
  expect(errors).toEqual([]);
  return applyEmployeeImport(rows, ADMIN);
}

describe("Hindi and Punjabi names in the employee Excel", () => {
  it("exports the four names right after FatherName", async () => {
    const buf = await buildEmployeeWorkbook([{ empCode: "E1", name: "RAM", fatherName: "MOHAN", nameHi: "राम", namePa: "ਰਾਮ", fatherNameHi: "मोहन", fatherNamePa: "ਮੋਹਨ" }]);
    const { head, row } = await sheetOf(buf);
    expect(head.slice(head.indexOf("FatherName") + 1, head.indexOf("FatherName") + 5)).toEqual(COLS);
    expect(row(2)).toMatchObject({ "Name (Hindi)": "राम", "Name (Punjabi)": "ਰਾਮ", "FatherName (Hindi)": "मोहन", "FatherName (Punjabi)": "ਮੋਹਨ" });
  });

  it("stores a Hindi name typed in the sheet", async () => {
    const c = code();
    await importRows(["EmpCode", "Name", "Name (Hindi)"], [[c, "RAM", "राम जी"]]);
    expect(await prisma.employee.findUniqueOrThrow({ where: { empCode: c } })).toMatchObject({ nameHi: "राम जी", namePa: "ਰਾਮ" });
  });

  it("keeps stored names when the columns are missing, or there but empty", async () => {
    const c = code();
    await importRows(["EmpCode", "Name", ...COLS], [[c, "RAM", "राम जी", "ਰਾਮ ਜੀ", "", ""]]);
    await importRows(["EmpCode", "Name", "Mobile"], [[c, "RAM", "9876543210"]]);
    expect(await prisma.employee.findUniqueOrThrow({ where: { empCode: c } })).toMatchObject({ nameHi: "राम जी", namePa: "ਰਾਮ ਜੀ" });
    await importRows(["EmpCode", "Name", ...COLS], [[c, "RAM", "", "", "", ""]]);
    expect(await prisma.employee.findUniqueOrThrow({ where: { empCode: c } })).toMatchObject({ nameHi: "राम जी", namePa: "ਰਾਮ ਜੀ" });
  });

  it("shows the four columns in the template's example row", async () => {
    const { row } = await sheetOf(await buildEmployeeWorkbook([], { example: true }));
    expect(row(2)).toMatchObject({ "Name (Hindi)": "राम कुमार", "Name (Punjabi)": "ਰਾਮ ਕੁਮਾਰ", "FatherName (Hindi)": "श्याम लाल", "FatherName (Punjabi)": "ਸ਼ਿਆਮ ਲਾਲ" });
  });
});
