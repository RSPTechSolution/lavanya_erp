import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { parseEmployeeWorkbook, buildEmployeeWorkbook, EMPLOYEE_COLUMNS } from "@/lib/excel/employees";

async function sheet(rows: (string | number)[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Employees");
  ws.addRow([...EMPLOYEE_COLUMNS]);
  for (const r of rows) ws.addRow(r);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function row(over: Record<string, string | number> = {}): (string | number)[] {
  const base: Record<string, string | number> = {
    EmpCode: "1007", Name: "Gurpreet Singh", PFESICovered: "Y", PFApplicable: "Y", ESIApplicable: "Y",
    IFSC: "PUNB0123400", UAN: "100123456789", Basic: 10000, DA: 2000, HRA: 3000, Conveyance: 0, OtherAllowance: 1000,
  };
  const r = { ...base, ...over };
  return EMPLOYEE_COLUMNS.map((c) => r[c] ?? "");
}

describe("employee workbook", () => {
  it("round-trips export → import", async () => {
    const buf = await buildEmployeeWorkbook([
      { empCode: "1007", name: "Gurpreet Singh", ifsc: "PUNB0123400", uan: "100123456789", pfEsiCovered: true, pfApplicable: true, esiApplicable: true, salary: { basic: 10000, da: 2000, hra: 3000, conveyance: 0, otherAllowance: 1000 } },
    ]);
    const { rows, errors } = await parseEmployeeWorkbook(buf);
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(rows[0].employee.empCode).toBe("1007");
    expect(rows[0].employee.uan).toBe("100123456789");
    expect(rows[0].salary).toEqual({ basic: 10000, da: 2000, hra: 3000, conveyance: 0, otherAllowance: 1000 });
  });

  it("reports a duplicate EmpCode by row number", async () => {
    const { errors } = await parseEmployeeWorkbook(await sheet([row(), row({ Name: "Someone Else" })]));
    expect(errors).toContainEqual({ row: 3, message: "EmpCode 1007 appears twice in this file (also row 2)" });
  });

  it("reports a bad IFSC with its row", async () => {
    const { errors } = await parseEmployeeWorkbook(await sheet([row({ IFSC: "BAD" })]));
    expect(errors[0].row).toBe(2);
    expect(errors[0].message).toContain("IFSC");
  });

  it("reads Y/N flags", async () => {
    const { rows } = await parseEmployeeWorkbook(await sheet([row({ PFESICovered: "N", ESIApplicable: "n" })]));
    expect(rows[0].employee.pfEsiCovered).toBe(false);
    expect(rows[0].employee.esiApplicable).toBe(false);
  });

  it("rejects a file whose header row is wrong", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("x").addRow(["Name", "Code"]);
    const { errors } = await parseEmployeeWorkbook(Buffer.from(await wb.xlsx.writeBuffer()));
    expect(errors[0].row).toBe(1);
  });
});
