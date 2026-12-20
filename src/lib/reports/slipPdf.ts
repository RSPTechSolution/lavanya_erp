import PDFDocument from "pdfkit";
import type { SheetRow } from "./salarySheet";
import { registerFonts, drawText, splitRuns, hasGlyph, fitText } from "./pdfText";
import { t, monthIn, type MsgKey } from "@/i18n";
import type { Lang } from "@/i18n/langs";

const SHELL = "#1c2620";
const ORANGE = "#e8641e";
const SAGE = "#5f7d5a";
const MUTED = "#5c655f";
const INK = "#1f2326";

export type SlipRow = SheetRow & { lang: Lang };

/**
 * One A4 page per employee, each in that slip's own language. Text is drawn with the bundled Noto fonts,
 * one font per script, so a Hindi label next to an English IFSC or a Punjabi name prints correctly.
 */
export function buildSlipPdf(company: { name: string; address?: string }, period: { year: number; month: number }, slips: SlipRow[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    registerFonts(doc);
    const fmt = new Intl.NumberFormat("en-IN");
    const sign = hasGlyph(doc, "latin", "₹") ? "₹ " : "Rs. ";
    const inr = (n: number) => sign + fmt.format(Math.round(n));

    slips.forEach((s, i) => {
      if (i > 0) doc.addPage();
      const L = (key: MsgKey, vars?: Record<string, string | number>) => t(s.lang, key, vars);
      const W = doc.page.width - 80;
      // header band with brand stripes
      doc.rect(0, 0, doc.page.width, 96).fill(SHELL);
      doc.save().rotate(-38, { origin: [doc.page.width - 60, 96] }).rect(doc.page.width - 180, 76, 260, 12).fill(ORANGE).rect(doc.page.width - 180, 92, 260, 22).fill(SAGE).restore();
      drawText(doc, company.name, 40, 22, { size: 18, bold: true, color: "#ffffff" });
      const address = company.address || "";
      if (address && splitRuns(address).every((r) => r.script === "latin")) {
        doc.font("latin").fontSize(9).fillColor("#c7d1ca").text(address, 40, 48, { width: 330, height: 14, ellipsis: true });
      } else if (address) {
        const fit = fitText(doc, address, { size: 9 }, 330);
        drawText(doc, fit.text, 40, 48, { size: fit.size, color: "#c7d1ca" });
      }
      drawText(doc, L("slip.title", { month: monthIn(s.lang, period.year, period.month) }), 40, 68, { size: 11, bold: true, color: "#ffffff" });

      let y = 120;
      const kv = (label: string, value: string, x: number, yy: number) => {
        drawText(doc, label, x, yy, { size: 8.5, color: MUTED });
        // Columns are 160–180pt apart: a long bank or department name shrinks, then shortens, rather than running into the next one.
        const fit = fitText(doc, value || "-", { size: 10, bold: true }, x >= 380 ? 165 : 170);
        drawText(doc, fit.text, x, yy + 12, { size: fit.size, bold: true, color: INK });
      };
      kv(L("slip.employee"), s.name, 40, y); kv(L("slip.code"), s.empCode, 220, y); kv(L("slip.department"), s.department ?? "", 380, y);
      y += 38;
      kv(L("slip.uan"), s.uan ?? "", 40, y); kv(L("slip.esiIp"), s.esiIp ?? "", 220, y); kv(L("slip.paidDaysLabel"), L("slip.paidDays", { paid: s.paidDays, days: s.daysInMonth }), 380, y);
      y += 38;
      kv(L("slip.bank"), s.bankName ?? "", 40, y); kv(L("slip.account"), s.accountNo ?? "", 220, y); kv(L("slip.ifsc"), s.ifsc ?? "", 380, y);
      y += 48;

      const colW = (W - 20) / 2;
      const table = (title: string, rows: [string, number][], x: number, total: [string, number]) => {
        doc.rect(x, y, colW, 24).fill("#eef0ee");
        drawText(doc, title, x + 10, y + 6, { size: 10, bold: true, color: INK });
        let yy = y + 32;
        for (const [l, v] of rows) {
          drawText(doc, l, x + 10, yy, { size: 10, color: INK });
          drawText(doc, inr(v), x, yy, { size: 10, color: INK, width: colW - 10, align: "right" });
          yy += 20;
        }
        return { yy, total, x };
      };
      const earn: [string, number][] = [[L("slip.basic"), s.basic], [L("slip.da"), s.da], [L("slip.hra"), s.hra], [L("slip.conveyance"), s.conveyance], [L("slip.otherAllowance"), s.otherAllowance], [L("slip.overtime"), s.otPay]];
      const ded: [string, number][] = [[L("slip.pf"), s.pfEmployee], [L("slip.esi"), s.esiEmployee], [L("slip.lwf"), s.lwfEmployee], [L("slip.loanEmi"), s.loanDeduction], [L("slip.advance"), s.advanceDeduction], [L("slip.other"), s.otherDeduction]];
      const a = table(L("slip.earnings"), earn.filter(([, v]) => v), 40, [L("slip.gross"), s.gross]);
      const b = table(L("slip.deductions"), ded.filter(([, v]) => v), 40 + colW + 20, [L("slip.totalDeductions"), s.totalDeductions]);
      const yt = Math.max(a.yy, b.yy) + 6;
      for (const tb of [a, b]) {
        doc.moveTo(tb.x, yt).lineTo(tb.x + colW, yt).lineWidth(0.8).strokeColor("#c3c9c4").stroke();
        drawText(doc, tb.total[0], tb.x + 10, yt + 8, { size: 10, bold: true, color: INK });
        drawText(doc, inr(tb.total[1]), tb.x, yt + 8, { size: 10, bold: true, color: INK, width: colW - 10, align: "right" });
      }
      const yn = yt + 40;
      doc.rect(40, yn, W, 48).fill(SHELL);
      drawText(doc, L("slip.netPay"), 56, yn + 10, { size: 10, color: "#a9b8ad" });
      drawText(doc, inr(s.netPay), 40, yn + 13, { size: 18, bold: true, color: "#ffffff", width: W - 16, align: "right" });
      drawText(doc, L("slip.footer"), 40, yn + 66, { size: 8, color: MUTED });
    });
    doc.end();
  });
}
