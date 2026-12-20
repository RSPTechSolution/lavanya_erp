import { describe, it, expect, vi } from "vitest";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { MESSAGES } from "@/i18n";
import { buildEmployeeWorkbook, EMPLOYEE_COLUMNS, ATTENDANCE_COLUMNS } from "@/lib/excel/employees";
import { importWorkbook } from "@/lib/excel/importFile";
import { ADMIN, HR } from "./helpers";

const session = vi.hoisted(() => ({ user: null as null | Record<string, unknown> }));
vi.mock("@/lib/session", async (orig) => ({ ...(await orig<object>()), getSessionUser: async () => session.user }));

const DEVA = /[\u0900-\u097F]/, GURU = /[\u0A00-\u0A7F]/;

async function template() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await buildEmployeeWorkbook([], { example: true })) as unknown as ArrayBuffer);
  return wb;
}
const noteText = (n: ExcelJS.Comment | string | undefined) =>
  typeof n === "string" ? n : ((n?.texts ?? []) as { text: string }[]).map((x) => x.text).join("");

describe("template notes and wording", () => {
  it("every template note has all three languages", async () => {
    const wb = await template();
    const emp = wb.getWorksheet("Employees")!, att = wb.getWorksheet("Attendance")!;
    const notes = [
      ...EMPLOYEE_COLUMNS.map((c, i) => [c, noteText(emp.getRow(1).getCell(i + 1).note)] as const),
      ...ATTENDANCE_COLUMNS.map((c, i) => [`Attendance ${c}`, noteText(att.getRow(1).getCell(i + 1).note)] as const),
    ];
    for (const [col, text] of notes) {
      expect(DEVA.test(text), `${col}: ${text}`).toBe(true);
      expect(GURU.test(text), `${col}: ${text}`).toBe(true);
    }
    expect(emp.getRow(1).values).toEqual([undefined, ...EMPLOYEE_COLUMNS]);
  });

  for (const [who, user, language] of [["an HR user reading Hindi", HR, "hi"], ["an admin reading English", ADMIN, "en"]] as const) {
    it(`a template imports cleanly for ${who}`, async () => {
      const code = `TPL-${language}-${Date.now()}`;
      const wb = await template();
      const emp = wb.getWorksheet("Employees")!;
      const row = EMPLOYEE_COLUMNS.map((c) => (c === "EmpCode" ? code : c === "Name" ? "Template Worker" : c === "Basic" ? 12000 : ""));
      emp.addRow(row);
      wb.getWorksheet("Attendance")!.addRow([code, "05-06-2037", "09:00", "17:30"]);
      session.user = { ...user, language };
      const res = await importWorkbook(Buffer.from(await wb.xlsx.writeBuffer()), user);
      expect(res.errors).toBeUndefined();
      // HR imports go to HR's own copy of the employee list.
      const count = user.role === "HR" ? prisma.hrEmployee.count({ where: { empCode: code } }) : prisma.employee.count({ where: { empCode: code } });
      expect(await count).toBe(1);
    });
  }

  it("wording export lists every phrase", async () => {
    session.user = { ...ADMIN, language: "en" };
    const { GET } = await import("@/app/api/wording/route");
    const res = await GET();
    expect(res.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await res.arrayBuffer());
    const ws = wb.worksheets[0];
    expect(ws.rowCount).toBe(Object.keys(MESSAGES).length + 1);
    expect((ws.getRow(1).values as unknown[]).slice(1)).toEqual(["Key", "English", "हिन्दी", "ਪੰਜਾਬੀ"]);
    const keys = Array.from({ length: ws.rowCount - 1 }, (_, i) => String(ws.getRow(i + 2).getCell(1).value));
    expect(keys).toEqual([...keys].sort());
  });

  it("only an admin can download the wording", async () => {
    session.user = { ...HR, language: "hi" };
    const { GET } = await import("@/app/api/wording/route");
    expect((await GET()).status).toBe(403);
  });
});
