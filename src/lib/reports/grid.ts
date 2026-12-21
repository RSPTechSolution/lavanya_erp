import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { registerFonts, drawText, fitText, textWidth } from "./pdfText";

/** One printed cell. `decimals` applies to numbers; `span` joins it with the columns to its right. */
export type Cell = { col: number; text: string | number; span?: number; bold?: boolean; align?: "left" | "center" | "right"; decimals?: number };
/** `box` draws every column's borders; `rule` draws one line under the row. */
export type Row = { cells: Cell[]; h?: number; box?: boolean; rule?: boolean };
/**
 * A printed sheet as rows of cells, drawn alike by the Excel and the PDF writer.
 * Sizes are in points. `header` repeats on every page; a block is never split between pages.
 */
export type Grid = {
  name: string; landscape: boolean; cols: number[]; rowHeight: number; fontSize: number;
  header: Row[]; blocks: Row[][];
  /** Column that carries "Page: n" on the header's row of this index. */
  page?: { row: number; col: number; span: number };
};

const MARGIN = 20;
const pageSize = (g: Grid) => (g.landscape ? { w: 842, h: 595 } : { w: 595, h: 842 });
const heightOf = (g: Grid, rows: Row[]) => rows.reduce((t, r) => t + (r.h ?? g.rowHeight), 0);
const show = (c: Cell) => (typeof c.text === "number" ? c.text.toFixed(c.decimals ?? 0) : c.text);

/** Whole blocks per page. */
export function paginate(g: Grid): Row[][][] {
  const room = pageSize(g).h - 2 * MARGIN - heightOf(g, g.header);
  const pages: Row[][][] = [[]];
  let used = 0;
  for (const b of g.blocks) {
    const h = heightOf(g, b);
    if (used + h > room && pages[pages.length - 1].length) { pages.push([]); used = 0; }
    pages[pages.length - 1].push(b);
    used += h;
  }
  return pages;
}

export async function gridToXlsx(g: Grid): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(g.name, {
    views: [{ state: "frozen", ySplit: g.header.length, showGridLines: false }],
    pageSetup: {
      paperSize: 9, orientation: g.landscape ? "landscape" : "portrait", scale: 96, horizontalCentered: true,
      margins: { left: 0.25, right: 0.25, top: 0.27, bottom: 0.27, header: 0.1, footer: 0.1 },
      printTitlesRow: `1:${g.header.length}`,
    },
  });
  if (g.page) ws.headerFooter.oddHeader = "&R&8Page: &P";
  // Points to Excel's character widths (7 px a character, 5 px padding, 96 px an inch).
  g.cols.forEach((w, i) => (ws.getColumn(i + 1).width = Math.max(1, ((w * 4) / 3 - 5) / 7)));
  const thin = { style: "thin" as const };
  const add = (r: Row) => {
    const row = ws.addRow([]);
    row.height = r.h ?? g.rowHeight;
    if (r.box) for (let c = 1; c <= g.cols.length; c++) row.getCell(c).border = { top: thin, left: thin, bottom: thin, right: thin };
    else if (r.rule) for (let c = 1; c <= g.cols.length; c++) row.getCell(c).border = { bottom: thin };
    for (const c of r.cells) {
      if (c.span && c.span > 1) ws.mergeCells(row.number, c.col + 1, row.number, c.col + c.span);
      const x = row.getCell(c.col + 1);
      x.value = c.text;
      x.font = { name: "Calibri", size: g.fontSize, bold: !!c.bold };
      x.alignment = { horizontal: c.align ?? "left", vertical: "middle", shrinkToFit: true };
      x.numFmt = typeof c.text === "number" ? (c.decimals ? `0.${"0".repeat(c.decimals)}` : "0") : "@";
    }
  };
  g.header.forEach(add);
  const pages = paginate(g);
  pages.forEach((blocks, i) => {
    for (const b of blocks) b.forEach(add);
    if (i < pages.length - 1) ws.lastRow!.addPageBreak();
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function gridToPdf(g: Grid): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: g.landscape ? "landscape" : "portrait", margin: 0, autoFirstPage: false });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    registerFonts(doc);
    const total = g.cols.reduce((a, b) => a + b, 0);
    const left = (pageSize(g).w - total) / 2;
    const edge = [left];
    for (const w of g.cols) edge.push(edge[edge.length - 1] + w);

    const draw = (r: Row, y: number) => {
      const h = r.h ?? g.rowHeight;
      doc.lineWidth(0.5).strokeColor("#000000");
      if (r.box) {
        // Column lines, except where a joined cell covers them.
        const inside = new Set(r.cells.flatMap((c) => Array.from({ length: (c.span ?? 1) - 1 }, (_, i) => c.col + 1 + i)));
        doc.rect(left, y, total, h).stroke();
        edge.forEach((x, i) => { if (!inside.has(i)) doc.moveTo(x, y).lineTo(x, y + h).stroke(); });
      } else if (r.rule) doc.moveTo(left, y + h).lineTo(left + total, y + h).stroke();
      for (const c of r.cells) {
        const text = show(c);
        if (!text) continue;
        const x = edge[c.col], w = edge[c.col + (c.span ?? 1)] - x - 3;
        const fit = fitText(doc, text, { size: g.fontSize, bold: c.bold }, w);
        const tw = textWidth(doc, fit.text, { size: fit.size, bold: c.bold });
        const dx = c.align === "right" ? w - tw : c.align === "center" ? (w - tw) / 2 : 0;
        drawText(doc, fit.text, x + 1.5 + dx, y + (h - fit.size * 1.36) / 2, { size: fit.size, bold: c.bold, color: "#000000" });
      }
    };

    paginate(g).forEach((blocks, p) => {
      doc.addPage();
      let y = MARGIN;
      g.header.forEach((r, i) => {
        const page = g.page?.row === i ? [{ col: g.page.col, span: g.page.span, text: `Page: ${p + 1}`, bold: true, align: "right" as const }] : [];
        draw({ ...r, cells: [...r.cells, ...page] }, y);
        y += r.h ?? g.rowHeight;
      });
      for (const r of blocks.flat()) { draw(r, y); y += r.h ?? g.rowHeight; }
    });
    doc.end();
  });
}
