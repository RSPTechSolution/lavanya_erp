import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { t } from "@/i18n";
import { buildSalarySheet } from "@/lib/reports/salarySheet";
import { buildAttendanceRegister } from "@/lib/reports/attendanceRegister";
import { createOrRefreshRun, finalizeRun } from "@/lib/payroll/run";
import { makeEmployee, ADMIN } from "./helpers";

const session = vi.hoisted(() => ({ user: null as null | Record<string, unknown> }));
vi.mock("@/lib/session", async (orig) => ({ ...(await orig<object>()), getSessionUser: async () => session.user }));

async function load(buf: Buffer | ArrayBuffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as ArrayBuffer);
  return wb.worksheets[0];
}
const rowValues = (ws: ExcelJS.Worksheet, n: number) => (ws.getRow(n).values as unknown[]).slice(1).map((v) => (v == null ? "" : String(v)));

const slip = { empCode: "1007", name: "Ravi Kumar", department: "Forging", designation: "Fitter", uan: "100123456789", esiIp: "1234567890", bankName: "PNB", accountNo: "1234567890", ifsc: "PUNB0123400",
  daysInMonth: 30, paidDays: 30, basic: 10000, da: 2000, hra: 3000, conveyance: 0, otherAllowance: 1000, otPay: 0, gross: 16000,
  pfEmployee: 1440, esiEmployee: 120, lwfEmployee: 5, loanDeduction: 0, advanceDeduction: 0, otherDeduction: 0, totalDeductions: 1565, netPay: 14435 };

describe("reports in the user's language", () => {
  it("salary sheet headings in Punjabi", async () => {
    const ws = await load(await buildSalarySheet({ company: "Lavanya International", year: 2037, month: 5, lang: "pa" }, [slip]));
    expect(rowValues(ws, 3)).toContain(t("pa", "reports.netPay"));
    expect(ws.name).toBe(t("pa", "reports.salarySheet"));
    expect(String(ws.getRow(1).getCell(1).value)).toContain("ਮਈ 2037");
    expect(ws.getSheetValues().flat().map(String)).toContain(t("pa", "reports.total"));
  });

  it("the attendance register keeps day codes and adds a legend", async () => {
    const dates = ["2037-05-01", "2037-05-02", "2037-05-03"];
    const buf = await buildAttendanceRegister({ company: "Lavanya International", year: 2037, month: 5, dates, rows: [
      { empCode: "1007", name: "Ravi Kumar", cells: ["P", "MP", "WO"], present: 1, halfDays: 0, paidLeave: 0, absent: 0, missedPunch: 1, otHours: 0 },
    ] }, "hi");
    const ws = await load(buf);
    expect(rowValues(ws, 2)).toContain(t("hi", "reports.present"));
    expect(rowValues(ws, 3).slice(2, 5)).toEqual(["P", "MP", "WO"]);
    const all = Array.from({ length: ws.rowCount }, (_, i) => rowValues(ws, i + 1));
    const legend = all.find((r) => r[0] === "P" && r[1] === t("hi", "common.status.P"));
    expect(legend).toBeTruthy();
    for (const code of ["A", "HD", "L", "WO", "H", "MP"]) expect(all.some((r) => r[0] === code && r[1] === t("hi", `common.status.${code}` as never))).toBe(true);
  });
});

describe("government files never change with the language", () => {
  let runId = 0;
  beforeAll(async () => {
    await prisma.employee.updateMany({ data: { active: false } });
    const e = await makeEmployee({ uan: "100999888777", esiIp: "2612345678", name: "Gurpreet Singh" });
    await prisma.salaryStructure.create({ data: { employeeId: e.id, effectiveFrom: new Date("2020-01-01"), basic: 10000, da: 2000, hra: 3000, conveyance: 0, otherAllowance: 1000 } });
    const run = await createOrRefreshRun(2037, 5, ADMIN);
    await finalizeRun(run.id, ADMIN);
    runId = run.id;
  });
  // A finalized 2037 run would count as a "later closed month" in other test files.
  afterAll(async () => {
    await prisma.payslip.deleteMany({ where: { runId } });
    await prisma.payrollRun.delete({ where: { id: runId } });
  });

  async function download(kind: string, language: string) {
    session.user = { ...ADMIN, language };
    const { GET } = await import("@/app/api/payroll/[runId]/[kind]/route");
    const res = await GET(new Request(`http://x/api/payroll/${runId}/${kind}`), { params: Promise.resolve({ runId: String(runId), kind }) });
    expect(res.status).toBe(200);
    return res;
  }

  it("ECR and ESI are identical whatever the language", async () => {
    expect(await (await download("ecr.txt", "hi")).text()).toBe(await (await download("ecr.txt", "en")).text());
    const hi = await load(await (await download("esi.xlsx", "hi")).arrayBuffer());
    const en = await load(await (await download("esi.xlsx", "en")).arrayBuffer());
    expect(hi.name).toBe(en.name);
    expect(hi.getSheetValues()).toEqual(en.getSheetValues());
    expect(rowValues(en, 1)[0]).toBe("IP Number");
  });

  it("the salary sheet download follows the user's language", async () => {
    const ws = await load(await (await download("sheet.xlsx", "hi")).arrayBuffer());
    expect(rowValues(ws, 3)).toContain(t("hi", "reports.netPay"));
  });
});

describe("the attendance register with leave types", () => {
  it("prints the type code on the day, a column per type that occurs, and the types in the legend", async () => {
    const dates = ["2037-05-04", "2037-05-05", "2037-05-06"];
    const buf = await buildAttendanceRegister({ company: "X", year: 2037, month: 5, dates,
      leaveTypes: [{ code: "CL", name: "आकस्मिक अवकाश" }, { code: "SL", name: "बीमारी अवकाश" }, { code: "EL", name: "अर्जित अवकाश" }],
      rows: [{ empCode: "1007", name: "Ravi Kumar", cells: ["CL", "SL", "L"], present: 0, halfDays: 0, paidLeave: 3, absent: 0, missedPunch: 0, otHours: 0, leaveByCode: { CL: 1, SL: 1, L: 1 } }] }, "hi");
    const ws = await load(buf);
    const head = rowValues(ws, 2);
    expect(head).toEqual(expect.arrayContaining(["CL", "SL", "L"]));
    expect(head).not.toContain("EL");
    expect(head).not.toContain(t("hi", "reports.leave"));
    expect(rowValues(ws, 3).slice(2, 5)).toEqual(["CL", "SL", "L"]);
    const row = rowValues(ws, 3);
    expect(row[head.indexOf("CL")]).toBe("1");
    const all = Array.from({ length: ws.rowCount }, (_, i) => rowValues(ws, i + 1));
    expect(all.find((r) => r[0] === "CL")?.[1]).toBe("आकस्मिक अवकाश");
  });
});
