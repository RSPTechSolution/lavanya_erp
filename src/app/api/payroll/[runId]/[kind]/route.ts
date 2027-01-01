import ExcelJS from "exceljs";
import { pickSlips } from "@/lib/payroll/pick";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { payslipsForUser } from "@/lib/payroll/run";
import { payslipsForHrRun } from "@/lib/hr/payroll";
import { getSettingsMap } from "@/lib/settings";
import { assertDownloadable, NotDownloadableError } from "@/lib/reports/guard";
import { buildSalarySheet, type SheetRow } from "@/lib/reports/salarySheet";
import { buildSlipPdf } from "@/lib/reports/slipPdf";
import { slipLangFor, getLang } from "@/i18n/server";
import { buildEcrLines } from "@/lib/reports/ecr";
import { buildEsiRows } from "@/lib/reports/esi";
import { loadWages } from "@/lib/reports/companyData";
import { wagesGrid } from "@/lib/reports/companySheets";
import { gridToPdf, gridToXlsx } from "@/lib/reports/grid";
import { loadTerms, personIn } from "@/lib/names/display";

const file = (body: Uint8Array | string, type: string, name: string) =>
  new Response(typeof body === "string" ? body : new Uint8Array(body), { headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"` } });

export async function GET(req: Request, { params }: { params: Promise<{ runId: string; kind: string }> }) {
  const user = await getSessionUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  const { runId, kind } = await params;
  const isHr = user.role === "HR";
  const run = isHr
    ? await prisma.hrPayrollRun.findUnique({ where: { id: Number(runId) } })
    : await prisma.payrollRun.findUnique({ where: { id: Number(runId) } });
  if (!run) return new Response("Not found", { status: 404 });
  try {
    assertDownloadable(run);
  } catch (e) {
    if (e instanceof NotDownloadableError) return new Response(e.message, { status: 400 });
    throw e;
  }
  const slips = isHr
    ? (await payslipsForHrRun(run.id)).map((p) => ({ ...p, employeeId: p.hrEmployeeId, employee: p.hrEmployee }))
    : await payslipsForUser(user, run.id);
  const settings = await getSettingsMap();
  const tag = `${run.year}-${String(run.month).padStart(2, "0")}`;
  const rows: SheetRow[] = slips.map((p) => ({ ...p, ...p.employee, empCode: p.employee.empCode, name: p.employee.name }));
  // Names, departments and designations print in the sheet's language; ECR and ESI below keep the English.
  const terms = kind === "ecr.txt" || kind === "esi.xlsx" ? new Map() : await loadTerms();

  if (kind === "sheet.xlsx") {
    const lang = await getLang();
    return file(await buildSalarySheet({ company: settings["company.name"], year: run.year, month: run.month, lang }, rows.map((r) => personIn(lang, r, terms))), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `salary-sheet-${tag}.xlsx`);
  }
  // FORM-1, the company's wages register.
  if (kind === "wages.xlsx" || kind === "wages.pdf") {
    const lang = await getLang();
    const named = slips.map((p) => ({ ...p, employee: personIn(lang, p.employee, terms) }));
    const grid = wagesGrid({ company: settings["company.name"], address: settings["company.address"] ?? "", year: run.year, month: run.month, rows: await loadWages(user, run.year, run.month, named) });
    return kind === "wages.pdf"
      ? file(await gridToPdf(grid), "application/pdf", `wages-register-${tag}.pdf`)
      : file(await gridToXlsx(grid), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `wages-register-${tag}.xlsx`);
  }
  if (kind === "slips.pdf" || /^slip-\d+\.pdf$/.test(kind)) {
    // slips.pdf?ids=1,2 prints only the people ticked on the run page.
    const only = kind === "slips.pdf" ? pickSlips(rows.map((r, i) => ({ ...r, employeeId: slips[i].employeeId })), new URL(req.url).searchParams.get("ids")) : rows.filter((_, i) => slips[i].employeeId === Number(kind.slice(5, -4)));
    if (only.length === 0) return new Response("No such payslip", { status: 404 });
    // Each slip in its worker's language; a single slip may ask for another with ?lang=en|hi|pa.
    const ask = kind === "slips.pdf" ? null : new URL(req.url).searchParams.get("lang");
    const withLang = only.map((r) => {
      const lang = slipLangFor(ask, { slipLanguage: (r as { slipLanguage?: string | null }).slipLanguage ?? null }, settings);
      return { ...personIn(lang, r, terms), lang };
    });
    const pdf = await buildSlipPdf({ name: settings["company.name"], address: settings["company.address"] }, { year: run.year, month: run.month }, withLang);
    return file(pdf, "application/pdf", kind === "slips.pdf" ? `salary-slips-${tag}.pdf` : `slip-${only[0].empCode}-${tag}.pdf`);
  }
  // Filing files: Admin uses all PF/ESI-covered payslips in main run; HR uses HR's own generated payslips.
  const covered =
    kind === "ecr.txt" || kind === "esi.xlsx"
      ? isHr
        ? slips.filter((p) => p.employee.pfEsiCovered)
        : await payslipsForUser({ role: "HR" }, run.id)
      : [];
  if (kind === "ecr.txt") {
    const pf = covered.filter((p) => p.employee.pfApplicable && p.pfWage > 0);
    const { text, missingUan } = buildEcrLines(pf.map((p) => ({ uan: p.employee.uan, name: p.employee.name, gross: p.gross, pfWage: p.pfWage, epsWage: p.pfWage, edliWage: p.pfWage, pfEmployee: p.pfEmployee, eps: p.eps, pfEmployerEpf: p.pfEmployerEpf, ncpDays: p.ncpDays, refund: 0 })));
    if (missingUan.length) return new Response(`Add a UAN for these employees before downloading the ECR: ${missingUan.join(", ")}`, { status: 400 });
    return file(text, "text/plain; charset=utf-8", `ECR-${tag}.txt`);
  }
  if (kind === "esi.xlsx") {
    const { rows: esi, missingIp } = buildEsiRows(covered.filter((p) => p.employee.esiApplicable).map((p) => ({ esiIp: p.employee.esiIp, name: p.employee.name, paidDays: p.paidDays, esiWage: p.esiWage, esiEmployee: p.esiEmployee, dol: p.employee.dol, month: tag })));
    if (missingIp.length) return new Response(`Add an ESI IP number for these employees before downloading: ${missingIp.join(", ")}`, { status: 400 });
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Sheet1");
    const cols = ["IP Number", "IP Name", "No of Days", "Total Monthly Wages", "Reason Code", "Last Working Day"] as const;
    ws.addRow([...cols]);
    for (const r of esi) ws.addRow(cols.map((c) => r[c]));
    ws.getColumn(1).numFmt = "@";
    return file(Buffer.from(await wb.xlsx.writeBuffer()), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `ESI-${tag}.xlsx`);
  }
  return new Response("Unknown file", { status: 404 });
}
