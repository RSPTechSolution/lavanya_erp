import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import ExcelJS from "exceljs";
import { systemFont } from "@/lib/reports/pdfText";
import { prisma } from "@/lib/db";
import { performanceDays, performanceGrid, musterGrid, wagesGrid, hmm, type PersonMonth } from "@/lib/reports/companySheets";
import { gridToXlsx, gridToPdf, paginate, roomFor, type Grid } from "@/lib/reports/grid";
import { createOrRefreshRun, finalizeRun } from "@/lib/payroll/run";
import { makeEmployee, ADMIN } from "./helpers";

const session = vi.hoisted(() => ({ user: null as null | Record<string, unknown> }));
vi.mock("@/lib/session", async (orig) => ({ ...(await orig<object>()), getSessionUser: async () => session.user }));

const at = (date: string, time: string) => new Date(`${date}T${time}:00`);
const shift = { name: "General", start: "09:00", end: "17:30" };
const rec = (date: string, status: string, x: object = {}) => ({ date, status, inTime: null, outTime: null, workedMinutes: 0, lateMinutes: 0, otMinutes: 0, ...x }) as never;
const base = { year: 2039, month: 5, holidays: new Set(["2039-05-04"]), weeklyOff: 0, shift, doj: null, dol: null, today: "2039-06-01" };
const texts = (g: Grid) => [...g.header, ...g.blocks.flat()].map((r) => r.cells.map((c) => c.text));

describe("performance days", () => {
  it("writes hours as H.MM", () => {
    expect(hmm(472)).toBe("7.52");
    expect(hmm(480)).toBe("8.00");
    expect(hmm(0)).toBe("");
  });
  it("uses the sheet's status words and computes early departure", () => {
    const d = performanceDays({ ...base, days: [
      rec("2039-05-02", "P", { inTime: at("2039-05-02", "09:09"), outTime: at("2039-05-02", "17:10"), workedMinutes: 451 }),
      rec("2039-05-03", "L"),
    ] });
    expect(d[0]).toMatchObject({ status: "WO", shift: "OFF" }); // 1 May 2039 is a Sunday
    expect(d[1]).toMatchObject({ status: "P", shift: "GEN", in: "09:09", out: "17:10", worked: "7.31", early: "0.20" });
    expect(d[2].status).toBe("EL");
    expect(d[3].status).toBe("HLD");
    expect(d[4].status).toBe("A");
  });
  it("measures a night shift's early departure against the next morning", () => {
    const d = performanceDays({ ...base, shift: { name: "Night", start: "21:00", end: "06:00" }, days: [
      rec("2039-05-02", "P", { inTime: at("2039-05-02", "21:00"), outTime: at("2039-05-03", "05:30") }),
    ] });
    expect(d[1].early).toBe("0.30");
  });
  it("leaves days before joining, after leaving and still to come blank", () => {
    const d = performanceDays({ ...base, doj: new Date(2039, 4, 10), dol: new Date(2039, 4, 20), today: "2039-05-12", days: [] });
    expect(d[8].status).toBe("");
    expect(d[9].status).toBe("A");
    expect(d[12].status).toBe("");
    expect(d[30].status).toBe("");
  });
});

const person: PersonMonth = { empCode: "T001", name: "TEST WORKER", designation: "FITTER", days: performanceDays({ ...base, days: [rec("2039-05-02", "P", { workedMinutes: 480 }), rec("2039-05-03", "HD"), rec("2039-05-05", "L")] }) };
const wage = { empCode: "T001", name: "TEST WORKER", fatherName: "FATHER NAME", designation: "FITTER", deviceUserId: "248", dob: new Date(1980, 0, 2), mobile: "9999999999", dol: null, doj: new Date(2024, 7, 1), esiIp: "2613676401", pfNo: "10118", uan: "101375231797",
  rate: 18000, basicRate: 12000, otRate: 0, otMinutes: 0, work: 23, off: 7, leave: 0, paidDays: 30, gross: 18000, otPay: 0, pfEmployee: 2160, eps: 1499, pfEmployerEpf: 661, esiEmployee: 135, lwfEmployee: 5, recovery: 0, otherDeduction: 0, loanBalance: 0, totalDeductions: 2300, netPay: 15700, bankName: "State Bank", accountNo: "001234567890" };

describe("the company's layouts", () => {
  it("Monthly Performance has the original's titles and rows", () => {
    const g = performanceGrid({ company: "Lavanya International", year: 2039, month: 5, people: [person] });
    const all = texts(g);
    expect(all.flat()).toContain("Company Name:LAVANYA INTERNATIONAL");
    expect(all.flat()).toContain("Monthly Performance from 01/05/2039 To 31/05/2039");
    const first = g.blocks[0].map((r) => r.cells.find((c) => c.col === 0 || c.col === 1)?.text ?? "");
    expect(first.filter(Boolean)).toEqual(["** Code & Name :-", "DATE", "SHIFT", "IN", "OUT", "W.HOUR", "LATE", "EARLY DEPAT.", "OT", "STATUS", "SHIFT ATTENDED"]);
    const totals = g.blocks[0].find((r) => r.cells.some((c) => c.label === "Present"))!.cells;
    // Under 01-02, 03-04, ... 19-20, as printed; the original gives no figure for Hours Worked.
    expect(totals.map((c) => [c.col - 1, c.label, c.text])).toEqual([
      [1, "Present", 1.5], [3, "Absent", expect.any(Number)], [5, "WeeklyOff", 5], [7, "Holiday", 1], [9, "Leave", 1],
      [11, "Overtime", ""], [13, "Late", ""], [15, "EarlyDeparture", ""], [17, "Hours Worked", ""], [19, "Late Days", "0"],
    ]);
  });
  it("Monthly Performance narrows a day nobody punched and keeps the sheet's width", () => {
    const days = performanceDays({ ...base, days: [2, 3, 5, 12, 13, 14].map((d) => { const x = `2039-05-${String(d).padStart(2, "0")}`; return rec(x, "P", { inTime: at(x, "09:00"), outTime: at(x, "17:30") }); }) });
    const g = performanceGrid({ company: "X", year: 2039, month: 5, people: [{ ...person, days }] });
    expect(g.cols[2 + 14]).toBeLessThan(g.cols[2 + 13] * 0.7); // 15 against 14
    expect(g.cols[2 + 7]).toBe(g.cols[2 + 13]); // 1 to 10 stay wide: the totals sit under them
    expect(g.cols.reduce((a, b) => a + b, 0)).toBeCloseTo(812);
    const none = performanceGrid({ company: "X", year: 2039, month: 5, people: [person] });
    expect(new Set(none.cols.slice(2)).size).toBe(1);
  });
  it("uses Calibri on every sheet, as Monthly Performance does", async () => {
    const p = performanceGrid({ company: "X", year: 2039, month: 5, people: [person] });
    const w = wagesGrid({ company: "X", address: "", year: 2039, month: 5, rows: [wage] });
    const fontOf = async (g: Grid, text: string) => {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load((await gridToXlsx(g)) as unknown as ArrayBuffer);
      let font: Partial<ExcelJS.Font> | undefined;
      wb.worksheets[0].eachRow((r) => r.eachCell((c) => { if (c.value === text) font = c.font; }));
      return font;
    };
    expect(await fontOf(p, "TEST WORKER")).toMatchObject({ name: "Calibri", size: 11, bold: true });
    expect(await fontOf(w, "TEST WORKER")).toMatchObject({ name: "Calibri", size: 11, bold: true });
    if (!systemFont("Calibri")) return; // not a Windows PC: the PDF falls back to Noto Sans
    expect((await gridToPdf(p)).toString("latin1")).toMatch(/\+Calibri-Bold/);
    expect((await gridToPdf(w)).toString("latin1")).toMatch(/\+Calibri-Bold/);
  });
  it("Excel writes a total as its word and a real number in one cell", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await gridToXlsx(performanceGrid({ company: "X", year: 2039, month: 5, people: [person] }))) as unknown as ArrayBuffer);
    let cell: ExcelJS.Cell | undefined;
    wb.worksheets[0].eachRow((r) => r.eachCell((c) => { if (c.numFmt?.includes("Present")) cell ??= c; }));
    expect(cell!.value).toBe(1.5);
    expect(cell!.numFmt).toBe('"Present"* 0.00');
  });
  it("Muster Roll counts offs and holidays together", () => {
    const all = texts(musterGrid({ company: "Lavanya International", year: 2039, month: 5, people: [person] }));
    expect(all).toContainEqual(["Sr.No", "Payroll", "Employee's Name", "DW", "HLD", "CL", "EL", "TOTAL"]);
    expect(all).toContainEqual([1, "T001", "TEST WORKER", 1.5, 6, 0, 1, 8.5]);
  });
  /** What stands beside each name in a worker's block. */
  const beside = (g: Grid) => Object.fromEntries(g.blocks[0].slice(1).flatMap((r) => r.cells.filter((c) => c.col % 2 === 0).map((c) => [c.text, r.cells.find((x) => x.col === c.col + 1)?.text])));
  it("FORM-1 writes every figure beside its name, in boxes", () => {
    const g = wagesGrid({ company: "Lavanya International", address: "Ludhiana", year: 2039, month: 5, rows: [wage] });
    expect(texts(g).flat()).toEqual(expect.arrayContaining(["Company Name:LAVANYA INTERNATIONAL", "LUDHIANA", "FORM - 1 (Under Payment of Wages Act)", "Payment of Salary/Wages Register for the month of May, 2039"]));
    expect(g.blocks[0][0].cells.map((c) => c.text)).toEqual(["Sr.No 1", "T001", "TEST WORKER", "S/O  FATHER NAME", "Designation :-  FITTER", "Signature"]);
    expect(beside(g)).toMatchObject({
      "Join On": "01/08/2024", "Birth Date": "02/01/1980", "ESI No": "2613676401", "PF No": "10118", UAN: "101375231797",
      Work: 23, Off: 7, Leave: "", Total: 30, Rate: 18000, "Basic + DA": 12000, Wages: 18000, "OT Amount": "",
      ESI: 135, PF: 2160, LWF: 5, Advance: "", Other: "", "Total Amount": 18000, "Total Deduction": 2300, "Net Payable": 15700, "FPF / EPF": "1499 / 661",
      Bank: "State Bank", "Account No": "001234567890", "Mobile No": "9999999999", "Emp Id": "248", "Left Date": "",
    });
    expect([...g.header, ...g.blocks.flat()].every((r) => r.box)).toBe(true);
  });
  it("prints 4 workers a page on Performance and 7 on FORM-1, in the PDF and in Excel's page breaks", async () => {
    const p = performanceGrid({ company: "X", year: 2039, month: 5, people: Array(9).fill(person) });
    const w = wagesGrid({ company: "X", address: "", year: 2039, month: 5, rows: Array(8).fill(wage) });
    expect(paginate(p).map((x) => x.length)).toEqual([4, 4, 1]);
    expect(paginate(w).map((x) => x.length)).toEqual([7, 1]);
    const pdf = (await gridToPdf(p)).toString("latin1");
    expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(3);
  });
  it("FORM-1 prints the member number of a full PF number, as the original does, and any other as typed", () => {
    const pf = (pfNo: string) => wagesGrid({ company: "X", address: "", year: 2039, month: 5, rows: [{ ...wage, pfNo }] }).blocks[0][4].cells[1].text;
    expect(pf("PBLDH00452170000010118")).toBe("10118");
    expect(pf("PB/LDH/45217/10118")).toBe("PB/LDH/45217/10118");
    expect(pf("10118")).toBe("10118");
  });
  it("prints names, fathers' names and designations in capitals, as the originals do", () => {
    const me = { ...person, name: "Test Worker", designation: "Die Fitter" };
    expect(texts(performanceGrid({ company: "X", year: 2039, month: 5, people: [me] })).flat()).toEqual(expect.arrayContaining(["TEST WORKER", "Designation :-  DIE FITTER"]));
    expect(texts(musterGrid({ company: "X", year: 2039, month: 5, people: [me] })).flat()).toContain("TEST WORKER");
    const w = texts(wagesGrid({ company: "X", address: "", year: 2039, month: 5, rows: [{ ...wage, name: "Test Worker", fatherName: "Father Name", designation: "Fitter" }] })).flat();
    expect(w).toEqual(expect.arrayContaining(["TEST WORKER", "S/O  FATHER NAME", "Designation :-  FITTER"]));
  });
  it("Excel prints one page wide in any program", async () => {
    const open = async (g: Grid) => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load((await gridToXlsx(g)) as unknown as ArrayBuffer); return wb.worksheets[0]; };
    const w = wagesGrid({ company: "X", address: "", year: 2039, month: 5, rows: Array(8).fill(wage) });
    const p = performanceGrid({ company: "X", year: 2039, month: 5, people: [person] });
    for (const g of [w, p]) {
      const ws = await open(g);
      expect(ws.pageSetup).toMatchObject({ orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 });
      // A header placed below the top margin breaks the page set-up in LibreOffice.
      expect(ws.pageSetup.margins!.header).toBeLessThan(ws.pageSetup.margins!.top);
    }
    expect((await open(w)).pageSetup.printTitlesRow).toBe("1:3");
  });
  it("text runs over the empty cells beside it and stops at a filled one", () => {
    const row = { cells: [{ col: 0, text: "A" }, { col: 3, text: "B" }] };
    const g: Grid = { name: "x", landscape: false, cols: [10, 20, 30, 40, 50], rowHeight: 10, fontSize: 7, font: "Calibri", scale: 1, margin: { top: 0, bottom: 0 }, header: [], blocks: [[row]] };
    expect(roomFor(g, row, row.cells[0])).toBe(57);
    expect(roomFor(g, row, row.cells[1])).toBe(87);
  });
  it("Excel keeps long numbers as text and money as numbers", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await gridToXlsx(wagesGrid({ company: "X", address: "", year: 2039, month: 5, rows: [wage] }))) as unknown as ArrayBuffer);
    const v = wb.worksheets[0].getSheetValues().flat();
    expect(v).toContain("001234567890");
    expect(v).toContain(15700);
  });
});

describe("downloads", () => {
  let runId = 0;
  const code = `CS${Date.now()}`;
  beforeAll(async () => {
    await prisma.employee.updateMany({ data: { active: false } });
    const e = await makeEmployee({ empCode: code, name: "Sheet Worker", uan: "100999888776", esiIp: "2612345679" });
    await prisma.salaryStructure.create({ data: { employeeId: e.id, effectiveFrom: new Date("2020-01-01"), basic: 10000, da: 2000, hra: 3000, conveyance: 0, otherAllowance: 0 } });
    await prisma.loan.create({ data: { employeeId: e.id, type: "LOAN", amount: 1000, emi: 100, startMonth: "2039-05", balance: 1000 } });
    // Worked every day so the pay covers the instalment.
    for (let d = 2; d <= 7; d++) await prisma.attendanceDay.create({ data: { employeeId: e.id, date: `2039-05-0${d}`, status: "P", workedMinutes: 480 } });
    const run = await createOrRefreshRun(2039, 5, ADMIN);
    await finalizeRun(run.id, ADMIN);
    runId = run.id;
  });
  afterAll(async () => {
    await prisma.loanRepayment.deleteMany({ where: { payrollRunId: runId } });
    await prisma.payslip.deleteMany({ where: { runId } });
    await prisma.payrollRun.delete({ where: { id: runId } });
  });
  const values = async (res: Response) => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await res.arrayBuffer());
    return wb.worksheets[0].getSheetValues().flat();
  };
  const sheet = async (kind: string, month = "2039-05") => {
    const { GET } = await import("@/app/api/reports/company/[kind]/route");
    return GET(new Request(`http://x/?month=${month}`), { params: Promise.resolve({ kind }) });
  };
  const payroll = async (kind: string) => {
    const { GET } = await import("@/app/api/payroll/[runId]/[kind]/route");
    return GET(new Request("http://x/"), { params: Promise.resolve({ runId: String(runId), kind }) });
  };

  it("serves the attendance sheets in both file types", async () => {
    session.user = { ...ADMIN };
    for (const k of ["performance", "muster"]) {
      expect(await values(await sheet(`${k}.xlsx`))).toContain(code);
      expect(Buffer.from(await (await sheet(`${k}.pdf`)).arrayBuffer()).subarray(0, 4).toString()).toBe("%PDF");
    }
  });
  it("refuses a signed-out user, a bad month and an unknown file", async () => {
    session.user = null;
    expect((await sheet("muster.pdf")).status).toBe(401);
    session.user = { ...ADMIN };
    expect((await sheet("muster.pdf", "2039-13")).status).toBe(400);
    expect((await sheet("other.pdf")).status).toBe(404);
  });
  it("FORM-1 matches the payslip and shows the balance left after the month", async () => {
    session.user = { ...ADMIN };
    const slip = await prisma.payslip.findFirstOrThrow({ where: { runId, employee: { empCode: code } } });
    expect(slip.loanDeduction).toBe(100);
    const v = await values(await payroll("wages.xlsx"));
    expect(v).toContain(slip.netPay);
    expect(v).toContain(slip.totalDeductions);
    expect(v).toContain(900);
    expect((await payroll("wages.pdf")).headers.get("content-type")).toBe("application/pdf");
  });
});

describe("leave types on the company sheets", () => {
  const codes = new Map([[1, "CL"], [2, "SL"]]);
  const days = performanceDays({ ...base, leaveCodes: codes, days: [
    rec("2039-05-02", "L", { leaveTypeId: 1 }),
    rec("2039-05-03", "L", { leaveTypeId: 1 }),
    rec("2039-05-05", "L", { leaveTypeId: 2 }),
    rec("2039-05-06", "L"),
    rec("2039-05-09", "HD", { leaveTypeId: 2 }),
  ] });
  it("prints the type's code on the day, and EL for leave without a type", () => {
    expect([days[1].status, days[2].status, days[4].status, days[5].status, days[8].status]).toEqual(["CL", "CL", "SL", "EL", "HD"]);
  });
  it("Muster Roll: CL in the CL column, every other leave in EL, a half day with leave counted half and half", () => {
    const me: PersonMonth = { empCode: "T009", name: "LEAVE WORKER", designation: null, days };
    const row = texts(musterGrid({ company: "X", year: 2039, month: 5, people: [me] })).find((r) => r[1] === "T009")!;
    // DW 0.5 (the half day), HLD 5 Sundays + 1 holiday, CL 2, EL 1 SL + 1 untyped + 0.5 SL, TOTAL 0.5 + 6 + 4.5.
    expect(row).toEqual([1, "T009", "LEAVE WORKER", 0.5, 6, 2, 2.5, 11]);
  });
  it("Monthly Performance keeps one Leave column with every leave day", () => {
    const me: PersonMonth = { empCode: "T009", name: "LEAVE WORKER", designation: null, days };
    const g = performanceGrid({ company: "X", year: 2039, month: 5, people: [me] });
    const totals = g.blocks[0].find((r) => r.cells.some((c) => c.label === "Present"))!.cells;
    expect(totals.find((c) => c.label === "Leave")?.text).toBe(4.5);
    expect(totals.find((c) => c.label === "Present")?.text).toBe(0.5);
  });
});
