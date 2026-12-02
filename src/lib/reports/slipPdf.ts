import PDFDocument from "pdfkit";
import type { SheetRow } from "./salarySheet";

const inr = (n: number) => "Rs. " + new Intl.NumberFormat("en-IN").format(Math.round(n));
const SHELL = "#1c2620";
const ORANGE = "#e8641e";
const SAGE = "#5f7d5a";
const MUTED = "#5c655f";

/** One A4 page per employee. Built-in Helvetica has no ₹ glyph, so amounts print as "Rs.". */
export function buildSlipPdf(company: { name: string; address?: string }, month: string, slips: SheetRow[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    slips.forEach((s, i) => {
      if (i > 0) doc.addPage();
      const W = doc.page.width - 80;
      // header band with brand stripes
      doc.rect(0, 0, doc.page.width, 90).fill(SHELL);
      doc.save().rotate(-38, { origin: [doc.page.width - 60, 90] }).rect(doc.page.width - 180, 70, 260, 12).fill(ORANGE).rect(doc.page.width - 180, 86, 260, 22).fill(SAGE).restore();
      doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(18).text(company.name, 40, 26);
      doc.font("Helvetica").fontSize(9).fillColor("#c7d1ca").text(company.address || "", 40, 50, { width: 330 });
      doc.font("Helvetica-Bold").fontSize(11).fillColor("#ffffff").text(`Salary slip · ${month}`, 40, 66);

      let y = 115;
      const kv = (label: string, value: string, x: number, yy: number) => {
        doc.font("Helvetica").fontSize(8.5).fillColor(MUTED).text(label, x, yy);
        doc.font("Helvetica-Bold").fontSize(10).fillColor("#1f2326").text(value || "-", x, yy + 11, { width: 160 });
      };
      kv("Employee", s.name, 40, y); kv("Code", s.empCode, 220, y); kv("Department", s.department ?? "", 380, y);
      y += 36;
      kv("UAN", s.uan ?? "", 40, y); kv("ESI IP", s.esiIp ?? "", 220, y); kv("Paid days", `${s.paidDays} of ${s.daysInMonth}`, 380, y);
      y += 36;
      kv("Bank", s.bankName ?? "", 40, y); kv("Account", s.accountNo ?? "", 220, y); kv("IFSC", s.ifsc ?? "", 380, y);
      y += 46;

      const colW = (W - 20) / 2;
      const table = (title: string, rows: [string, number][], x: number, total: [string, number]) => {
        doc.rect(x, y, colW, 22).fill("#eef0ee");
        doc.font("Helvetica-Bold").fontSize(10).fillColor("#1f2326").text(title, x + 10, y + 7);
        let yy = y + 30;
        for (const [l, v] of rows) {
          doc.font("Helvetica").fontSize(10).fillColor("#1f2326").text(l, x + 10, yy);
          doc.text(inr(v), x, yy, { width: colW - 10, align: "right" });
          yy += 18;
        }
        return { yy, total, x };
      };
      const earn: [string, number][] = [["Basic", s.basic], ["DA", s.da], ["HRA", s.hra], ["Conveyance", s.conveyance], ["Other allowance", s.otherAllowance], ["Overtime", s.otPay]];
      const ded: [string, number][] = [["Provident Fund", s.pfEmployee], ["ESI", s.esiEmployee], ["Labour Welfare Fund", s.lwfEmployee], ["Loan EMI", s.loanDeduction], ["Advance", s.advanceDeduction], ["Other", s.otherDeduction]];
      const a = table("Earnings", earn.filter(([, v]) => v), 40, ["Gross earnings", s.gross]);
      const b = table("Deductions", ded.filter(([, v]) => v), 40 + colW + 20, ["Total deductions", s.totalDeductions]);
      const yt = Math.max(a.yy, b.yy) + 6;
      for (const t of [a, b]) {
        doc.moveTo(t.x, yt).lineTo(t.x + colW, yt).lineWidth(0.8).strokeColor("#c3c9c4").stroke();
        doc.font("Helvetica-Bold").fontSize(10).fillColor("#1f2326").text(t.total[0], t.x + 10, yt + 8);
        doc.text(inr(t.total[1]), t.x, yt + 8, { width: colW - 10, align: "right" });
      }
      const yn = yt + 40;
      doc.rect(40, yn, W, 46).fill(SHELL);
      doc.font("Helvetica").fontSize(10).fillColor("#a9b8ad").text("Net pay", 56, yn + 10);
      doc.font("Helvetica-Bold").fontSize(18).fillColor("#ffffff").text(inr(s.netPay), 40, yn + 13, { width: W - 16, align: "right" });
      doc.font("Helvetica").fontSize(8).fillColor(MUTED).text("This is a computer-generated salary slip and does not need a signature.", 40, yn + 64);
    });
    doc.end();
  });
}
