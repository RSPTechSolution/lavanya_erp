import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { buildEcrLines } from "@/lib/reports/ecr";
import { buildEsiRows } from "@/lib/reports/esi";
import { buildSalarySheet } from "@/lib/reports/salarySheet";
import { buildSlipPdf } from "@/lib/reports/slipPdf";
import { assertDownloadable } from "@/lib/reports/guard";

const ravi = { uan: "100123456789", name: "Ravi Kumar", gross: 16000, pfWage: 12000, epsWage: 12000, edliWage: 12000, pfEmployee: 1440, eps: 1000, pfEmployerEpf: 440, ncpDays: 0, refund: 0 };

describe("buildEcrLines", () => {
  it("writes one EPFO ECR 2.0 line per member", () => {
    const { text } = buildEcrLines([ravi]);
    expect(text).toBe("100123456789#~#Ravi Kumar#~#16000#~#12000#~#12000#~#12000#~#1440#~#1000#~#440#~#0#~#0");
  });
  it("leaves out members without a UAN and lists them", () => {
    const { text, missingUan } = buildEcrLines([ravi, { ...ravi, uan: "", name: "Neha Arora" }]);
    expect(text.split("\n")).toHaveLength(1);
    expect(missingUan).toEqual(["Neha Arora"]);
  });
  it("rounds NCP days to whole days", () => {
    expect(buildEcrLines([{ ...ravi, ncpDays: 2.5 }]).text.endsWith("#~#3#~#0")).toBe(true);
  });
});

describe("buildEsiRows", () => {
  const base = { esiIp: "1234567890", name: "Ravi Kumar", paidDays: 30, esiWage: 16000, esiEmployee: 120, dol: null as Date | null, month: "2026-11" };
  it("writes covered employees", () => {
    expect(buildEsiRows([base]).rows).toEqual([{ "IP Number": "1234567890", "IP Name": "Ravi Kumar", "No of Days": 30, "Total Monthly Wages": 16000, "Reason Code": "", "Last Working Day": "" }]);
  });
  it("leaves out employees above the ceiling and lists them", () => {
    const r = buildEsiRows([{ ...base, name: "Big Earner", esiWage: 0, esiEmployee: 0 }]);
    expect(r.rows).toEqual([]);
    expect(r.outOfCoverage).toEqual(["Big Earner"]);
  });
  it("marks a leaver with reason 2 and the last working day", () => {
    const r = buildEsiRows([{ ...base, paidDays: 10, esiWage: 5333, dol: new Date("2026-11-10T00:00:00") }]);
    expect(r.rows[0]).toMatchObject({ "Reason Code": "2", "Last Working Day": "10/11/2026" });
  });
  it("lists employees without an IP number", () => {
    expect(buildEsiRows([{ ...base, esiIp: null, name: "No IP" }]).missingIp).toEqual(["No IP"]);
  });
});

describe("salary sheet and slips", () => {
  const slip = { empCode: "1007", name: "Ravi Kumar", department: "Forging", designation: "Fitter", uan: "100123456789", esiIp: "1234567890", bankName: "PNB", accountNo: "1234567890", ifsc: "PUNB0123400",
    daysInMonth: 30, paidDays: 30, basic: 10000, da: 2000, hra: 3000, conveyance: 0, otherAllowance: 1000, otPay: 0, gross: 16000,
    pfEmployee: 1440, esiEmployee: 120, lwfEmployee: 5, loanDeduction: 0, advanceDeduction: 0, otherDeduction: 0, totalDeductions: 1565, netPay: 14435 };
  it("builds a workbook with a header, the row and a total", async () => {
    const buf = await buildSalarySheet({ company: "Lavanya International", year: 2026, month: 11, lang: "en" }, [slip]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    const values = ws.getSheetValues().flat().map(String);
    expect(values).toContain("RAVI KUMAR");
    expect(values).not.toContain("Conveyance"); // nobody has any
    expect(values).toContain("14435");
    expect(values).toContain("TOTAL");
  });
  it("renders a PDF", async () => {
    const buf = await buildSlipPdf({ name: "Lavanya International", address: "Punjab" }, { year: 2026, month: 11 }, [{ ...slip, lang: "en" }]);
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
  });
});

describe("assertDownloadable", () => {
  it("refuses a draft", () => {
    expect(() => assertDownloadable({ status: "DRAFT" })).toThrow("Finalize");
  });
  it("allows final and locked", () => {
    expect(() => assertDownloadable({ status: "FINAL" })).not.toThrow();
    expect(() => assertDownloadable({ status: "LOCKED" })).not.toThrow();
  });
});
