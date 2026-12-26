import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
// Slips, the salary sheet and the registers print names and departments in their language; filing files stay English.
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { createOrRefreshRun, finalizeRun } from "@/lib/payroll/run";
import { loadPeople } from "@/lib/reports/companyData";
import { performanceGrid } from "@/lib/reports/companySheets";
import { gridToPdf } from "@/lib/reports/grid";
import { makeEmployee, ADMIN } from "./helpers";

const session = vi.hoisted(() => ({ user: null as null | Record<string, unknown> }));
vi.mock("@/lib/session", async (orig) => ({ ...(await orig<object>()), getSessionUser: async () => session.user }));
const slipCalls = vi.hoisted(() => ({ rows: [] as { name: string; lang: string }[] }));
vi.mock("@/lib/reports/slipPdf", () => ({ buildSlipPdf: async (_c: unknown, _m: unknown, rows: { name: string; lang: string }[]) => { slipCalls.rows = rows; return Buffer.from("%PDF"); } }));

const Y = 2039, M = 3;
let runId = 0;
const cellsOf = async (res: Response) => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await res.arrayBuffer());
  return wb.worksheets[0].getSheetValues().flat(2).filter((v) => v != null).map(String);
};

beforeAll(async () => {
  await prisma.employee.updateMany({ data: { active: false } });
  const ram = await makeEmployee({ name: "RAM KUMAR", uan: "100555666777" });
  await prisma.employee.update({ where: { id: ram.id }, data: { nameHi: "राम कुमार", namePa: "ਰਾਮ ਕੁਮਾਰ", fatherName: "MOHAN LAL", fatherNameHi: "मोहन लाल", designation: "Helper", slipLanguage: "pa" } });
  const plain = await makeEmployee({ name: "JOHN PLAIN", uan: "100555666778" });
  await prisma.employee.update({ where: { id: plain.id }, data: { slipLanguage: "en" } });
  for (const e of [ram, plain]) await prisma.salaryStructure.create({ data: { employeeId: e.id, effectiveFrom: new Date("2020-01-01"), basic: 10000, da: 0, hra: 0, conveyance: 0, otherAllowance: 0 } });
  const run = await createOrRefreshRun(Y, M, ADMIN);
  await finalizeRun(run.id, ADMIN);
  runId = run.id;
});
// A finalized run would count as a later closed month in other test files.
afterAll(async () => {
  await prisma.payslip.deleteMany({ where: { runId } });
  await prisma.payrollRun.delete({ where: { id: runId } });
});

async function payroll(kind: string, language = "hi") {
  session.user = { ...ADMIN, language };
  const { GET } = await import("@/app/api/payroll/[runId]/[kind]/route");
  const res = await GET(new Request(`http://x/api/payroll/${runId}/${kind}`), { params: Promise.resolve({ runId: String(runId), kind }) });
  expect(res.status).toBe(200);
  return res;
}
async function company(kind: string) {
  session.user = { ...ADMIN, language: "hi" };
  const { GET } = await import("@/app/api/reports/company/[kind]/route");
  const res = await GET(new Request(`http://x/api/reports/company/${kind}?month=${Y}-0${M}`), { params: Promise.resolve({ kind }) });
  expect(res.status).toBe(200);
  return res;
}

describe("names in the user's language", () => {
  it("salary sheet: Hindi name where there is one, English otherwise", async () => {
    const cells = await cellsOf(await payroll("sheet.xlsx"));
    expect(cells).toContain("राम कुमार");
    expect(cells).toContain("JOHN PLAIN");
    expect(cells).not.toContain("RAM KUMAR");
  });

  it("Monthly Performance: Hindi name and the dictionary's Hindi designation", async () => {
    const cells = (await cellsOf(await company("performance.xlsx"))).join("|");
    expect(cells).toContain("राम कुमार");
    expect(cells).toContain("सहायक");
  });

  it("attendance register: Hindi name", async () => {
    session.user = { ...ADMIN, language: "hi" };
    const { GET } = await import("@/app/api/reports/attendance/route");
    expect(await cellsOf(await GET(new Request(`http://x/api/reports/attendance?month=${Y}-0${M}`)))).toContain("राम कुमार");
  });

  it("FORM-1: Hindi father's name", async () => {
    expect((await cellsOf(await payroll("wages.xlsx"))).join("|")).toContain("मोहन लाल");
  });
});

describe("names in each worker's slip language", () => {
  it("gives the Punjabi slip the Punjabi name and the English slip the English one", async () => {
    await payroll("slips.pdf", "hi");
    const byLang = Object.fromEntries(slipCalls.rows.map((r) => [r.lang, r.name]));
    expect(byLang).toEqual({ pa: "ਰਾਮ ਕੁਮਾਰ", en: "JOHN PLAIN" });
  });
});

describe("filing files", () => {
  it("ECR keeps the English name", async () => {
    const text = await (await payroll("ecr.txt")).text();
    expect(text).toContain("RAM KUMAR");
    expect(text).not.toMatch(/[\u0900-\u097F]/);
  });
});

describe("register PDF with Hindi names", () => {
  it("draws Hindi through a Noto Devanagari font", async () => {
    const people = await loadPeople({ role: "ADMIN" }, Y, M, undefined, "hi");
    const pdf = await gridToPdf(performanceGrid({ company: "Lavanya International", year: Y, month: M, people: [...people.values()] }));
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.toString("latin1")).toMatch(/NotoSansDevanagari/);
  });
});
