import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { parseEmployeeWorkbook, buildEmployeeWorkbook, EMPLOYEE_COLUMNS, SHEET_COLUMNS, ATTENDANCE_COLUMNS } from "@/lib/excel/employees";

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

async function byHeader(headers: string[], rows: (string | number)[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Employees");
  ws.addRow(headers);
  for (const r of rows) ws.addRow(r);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe("employee sheet read by header name", () => {
  it("reads columns in any order", async () => {
    const { rows, errors } = await parseEmployeeWorkbook(await byHeader(["Name", "EmpCode", "Basic"], [["Gurpreet Singh", "1007", 10000]]));
    expect(errors).toEqual([]);
    expect(rows[0].employee.empCode).toBe("1007");
    expect(rows[0].salary?.basic).toBe(10000);
  });

  it("accepts the old DeviceUserId header as eSSL ID", async () => {
    const { rows } = await parseEmployeeWorkbook(await byHeader(["EmpCode", "Name", "DeviceUserId"], [["1007", "Gurpreet Singh", "45"]]));
    expect(rows[0].employee.deviceUserId).toBe("45");
  });

  it("reads the eSSL ID header", async () => {
    const { rows } = await parseEmployeeWorkbook(await byHeader(["EmpCode", "Name", "eSSL ID"], [["1007", "Gurpreet Singh", "46"]]));
    expect(rows[0].employee.deviceUserId).toBe("46");
  });

  it("a missing EmpCode header is an error naming it", async () => {
    const { errors } = await parseEmployeeWorkbook(await byHeader(["Name", "Basic"], [["Gurpreet Singh", 10000]]));
    expect(errors[0].row).toBe(1);
    expect(errors[0].message).toMatch(/EmpCode/);
  });

  it("skips EXAMPLE rows", async () => {
    const { rows, errors } = await parseEmployeeWorkbook(
      await byHeader(["EmpCode", "Name"], [["EXAMPLE-001", "Ram Kumar"], ["example-2", "Shyam"], ["1007", "Gurpreet Singh"]]),
    );
    expect(errors).toEqual([]);
    expect(rows.map((r) => r.employee.empCode)).toEqual(["1007"]);
  });

  it("reads OT Rate and Salary From", async () => {
    const { rows, errors } = await parseEmployeeWorkbook(
      await byHeader(["EmpCode", "Name", "Basic", "OT Rate", "Salary From"], [["1007", "Gurpreet Singh", 10000, 85, "2026-12"]]),
    );
    expect(errors).toEqual([]);
    expect(rows[0].otRate).toBe(85);
    expect(rows[0].salaryFrom).toBe("2026-12");
  });

  it("empty OT Rate and Salary From are null", async () => {
    const { rows } = await parseEmployeeWorkbook(await byHeader(["EmpCode", "Name", "OT Rate", "Salary From"], [["1007", "Gurpreet Singh", "", ""]]));
    expect(rows[0].otRate).toBeNull();
    expect(rows[0].salaryFrom).toBeNull();
  });

  it("a bad Salary From is an error", async () => {
    const { errors } = await parseEmployeeWorkbook(await byHeader(["EmpCode", "Name", "Salary From"], [["1007", "Gurpreet Singh", "Dec 2026"]]));
    expect(errors[0].message).toMatch(/Salary From/);
  });

  it("a negative OT Rate is an error", async () => {
    const { errors } = await parseEmployeeWorkbook(await byHeader(["EmpCode", "Name", "OT Rate"], [["1007", "Gurpreet Singh", -5]]));
    expect(errors[0].message).toMatch(/OT Rate/);
  });
  it("a Salary From that Excel turned into a date still reads as the month", async () => {
    const { rows, errors } = await parseEmployeeWorkbook(
      await byHeader(["EmpCode", "Name", "Salary From"], [["1007", "Gurpreet Singh", new Date(Date.UTC(2026, 11, 1)) as unknown as string]]),
    );
    expect(errors).toEqual([]);
    expect(rows[0].salaryFrom).toBe("2026-12");
  });
});

async function load(buf: Buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  return wb;
}

describe("template", () => {
  it("the template's row 2 is an example and parses to nothing", async () => {
    const buf = await buildEmployeeWorkbook([], { example: true });
    const { rows, errors } = await parseEmployeeWorkbook(buf);
    expect(errors).toEqual([]);
    expect(rows).toEqual([]);
    const ws = (await load(buf)).getWorksheet("Employees")!;
    expect(ws.getRow(2).getCell(1).value).toBe("EXAMPLE-001");
  });

  it("the template has an Attendance sheet with the four headers and an example line", async () => {
    const ws = (await load(await buildEmployeeWorkbook([], { example: true }))).getWorksheet("Attendance")!;
    expect(ws).toBeTruthy();
    expect([1, 2, 3, 4].map((i) => ws.getRow(1).getCell(i).value)).toEqual([...ATTENDANCE_COLUMNS]);
    expect(ws.getRow(2).getCell(1).value).toBe("EXAMPLE-001");
  });

  it("eSSL ID is the third column and every header has a note", async () => {
    const ws = (await load(await buildEmployeeWorkbook([], { example: true }))).getWorksheet("Employees")!;
    expect(ws.getRow(1).getCell(3).value).toBe("eSSL ID");
    SHEET_COLUMNS.forEach((c, i) => expect(ws.getRow(1).getCell(i + 1).note, c).toBeTruthy());
  });

  it("neither the sample nor an export carries Salary From or Slip Language", async () => {
    for (const buf of [await buildEmployeeWorkbook([], { example: true }), await buildEmployeeWorkbook([{ empCode: "1007", name: "Gurpreet Singh", slipLanguage: "pa" }])]) {
      const heads = ((await load(buf)).getWorksheet("Employees")!.getRow(1).values as string[]).slice(1);
      expect(heads).not.toContain("Salary From");
      expect(heads).not.toContain("Slip Language");
      expect(heads[heads.length - 1]).toBe("OT Rate");
    }
  });

  it("an export has no example rows", async () => {
    const ws = (await load(await buildEmployeeWorkbook([{ empCode: "1007", name: "Gurpreet Singh" }]))).getWorksheet("Employees")!;
    expect(ws.getRow(2).getCell(1).value).toBe("1007");
    expect(ws.rowCount).toBe(2);
  });

  // Salary From stays empty on export: re-importing an edited export starts the change this month, never rewrites history.
  it("export writes OT Rate and leaves Salary From empty", async () => {
    const buf = await buildEmployeeWorkbook([
      { empCode: "1007", name: "Gurpreet Singh", salary: { basic: 10000, da: 0, hra: 1000, conveyance: 800, otherAllowance: 0, otRatePerHour: 90, effectiveFrom: new Date(2026, 10, 1) } },
    ]);
    const { rows, errors } = await parseEmployeeWorkbook(buf);
    expect(errors).toEqual([]);
    expect(rows[0].otRate).toBe(90);
    expect(rows[0].salaryFrom).toBeNull();
  });
});
