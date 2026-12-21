import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { registerFonts, systemFont, drawText, textWidth } from "./pdfText";

/**
 * One printed cell. `decimals` applies to numbers; `span` joins it with the columns to its right.
 * `label` is a word at the cell's left with `text` at its right. `clip` cuts long text at the next filled cell instead of shrinking it.
 */
export type Cell = { col: number; text: string | number; span?: number; bold?: boolean; align?: "left" | "center" | "right"; decimals?: number; size?: number; label?: string; clip?: boolean };
/** `box` draws every column's borders; `rule` draws one line under the row. A row taller than `rowHeight` keeps its text in the middle, or as `valign` says. */
export type Row = { cells: Cell[]; h?: number; box?: boolean; rule?: boolean; valign?: "top" | "bottom" };
/**
 * A printed sheet as rows of cells, drawn alike by the Excel and the PDF writer.
 * Sizes are in points on paper. Excel holds them divided by `scale` and prints at that scale, as the originals do. `header` repeats on every page; a block is never split between pages.
 */
export type Grid = {
  name: string; landscape: boolean; cols: number[]; rowHeight: number; fontSize: number;
  font: "Calibri" | "Tahoma"; scale: number; margin: { top: number; bottom: number };
  header: Row[]; blocks: Row[][];
  /** Column that carries "Page: n" on the header's row of this index. */
  page?: { row: number; col: number; span: number };
};

const PAD = 1.5;
const pageSize = (g: Grid) => (g.landscape ? { w: 842, h: 595 } : { w: 595, h: 842 });
const heightOf = (g: Grid, rows: Row[]) => rows.reduce((t, r) => t + (r.h ?? g.rowHeight), 0);
/** Blank space at each side of the centred sheet. */
const SIDE = (g: Grid) => Math.floor((pageSize(g).w - g.cols.reduce((a, b) => a + b, 0)) / 2) - 2;
const show = (c: Cell) => (typeof c.text === "number" ? c.text.toFixed(c.decimals ?? 0) : c.text);

/** Width a cell's text may use: its own columns, and the empty ones beside it, as Excel lets text run over them. */
export function roomFor(g: Grid, row: Row, c: Cell): number {
  const filled = (col: number) => row.cells.some((o) => o !== c && (o.text !== "" || !!o.label) && col >= o.col && col < o.col + (o.span ?? 1));
  let from = c.col, to = c.col + (c.span ?? 1);
  if (typeof c.text === "string" && !c.label && to - from === 1) {
    if (c.align === "right") while (from > 0 && !filled(from - 1)) from--;
    else if (c.align !== "center") while (to < g.cols.length && !filled(to)) to++;
  }
  return g.cols.slice(from, to).reduce((a, b) => a + b, 0) - 2 * PAD;
}

/** The heading rows of a page, with its number where the sheet has one. */
const headerOf = (g: Grid, page: number): Row[] =>
  g.header.map((r, i) => (g.page?.row === i ? { ...r, cells: [...r.cells, { col: g.page.col, span: g.page.span, text: `Page: ${page + 1}`, bold: true, align: "right" }] } : r));

/** Whole blocks per page. */
export function paginate(g: Grid): Row[][][] {
  const room = pageSize(g).h - g.margin.top - g.margin.bottom - heightOf(g, g.header);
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
    views: [g.page ? { showGridLines: false } : { state: "frozen", ySplit: g.header.length, showGridLines: false }],
    pageSetup: {
      paperSize: 9, orientation: g.landscape ? "landscape" : "portrait", // One page wide whatever the program; the margins leave room for exactly `scale` and for whole blocks.
      fitToPage: true, fitToWidth: 1, fitToHeight: 0, scale: Math.round(g.scale * 100), horizontalCentered: true,
      margins: { left: SIDE(g) / 72, right: SIDE(g) / 72, top: g.margin.top / 72, bottom: g.margin.bottom / 72, header: 0.1, footer: 0.1 },
      ...(g.page ? {} : { printTitlesRow: `1:${g.header.length}` }),
    },
  });
  // Points to Excel's character widths (7 px a character, 5 px padding, 96 px an inch).
  g.cols.forEach((w, i) => (ws.getColumn(i + 1).width = Math.max(1, (Math.floor((w / g.scale) * 4 / 3) - 5) / 7)));
  const thin = { style: "thin" as const };
  const add = (r: Row) => {
    const row = ws.addRow([]);
    row.height = (r.h ?? g.rowHeight) / g.scale;
    if (r.box) for (let c = 1; c <= g.cols.length; c++) row.getCell(c).border = { top: thin, left: thin, bottom: thin, right: thin };
    else if (r.rule) for (let c = 1; c <= g.cols.length; c++) row.getCell(c).border = { bottom: thin };
    for (const c of r.cells) {
      if (c.span && c.span > 1) ws.mergeCells(row.number, c.col + 1, row.number, c.col + c.span);
      const x = row.getCell(c.col + 1);
      const number = typeof c.text === "number";
      const fmt = c.decimals ? `0.${"0".repeat(c.decimals)}` : "0";
      x.value = !number && c.label ? `${c.label} ${c.text}`.trim() : c.text;
      x.font = { name: g.font, size: Math.round((c.size ?? g.fontSize) / g.scale), bold: !!c.bold };
      // Text beside an empty cell runs over it; only a boxed-in text shrinks.
      const own = (c.span ?? 1) > 1 || c.align === "center" || roomFor(g, r, c) <= g.cols[c.col];
      x.alignment = { horizontal: c.align ?? "left", vertical: r.valign ?? "middle", shrinkToFit: own && !c.clip && !(number && c.label) };
      // "* " fills the space between the word and the number, so the cell stays a number.
      x.numFmt = number ? (c.label ? `"${c.label}"* ${fmt}` : fmt) : "@";
    }
  };
  const pages = paginate(g);
  pages.forEach((blocks, i) => {
    // With page numbers the headings are written out on each page; otherwise Excel repeats the first rows.
    if (i === 0 || g.page) headerOf(g, i).forEach(add);
    for (const b of blocks) b.forEach(add);
    if (i < pages.length - 1) ws.lastRow!.addPageBreak();
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Height of a capital letter, as a part of the font size. */
const CAP = 0.7;
const ascent = (doc: PDFKit.PDFDocument, bold?: boolean) => (doc.font(bold ? "latin-b" : "latin") as unknown as { _font: { ascender: number } })._font.ascender / 1000;

export function gridToPdf(g: Grid): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: g.landscape ? "landscape" : "portrait", margin: 0, autoFirstPage: false });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    registerFonts(doc, systemFont(g.font));
    const total = g.cols.reduce((a, b) => a + b, 0);
    const left = (pageSize(g).w - total) / 2;
    const edge = [left];
    for (const w of g.cols) edge.push(edge[edge.length - 1] + w);

    const draw = (r: Row, y: number) => {
      const h = r.h ?? g.rowHeight;
      const mid = r.valign === "top" ? y + g.rowHeight / 2 : r.valign === "bottom" ? y + h - g.rowHeight / 2 : y + h / 2;
      doc.lineWidth(0.5).strokeColor("#000000");
      if (r.box) {
        // Column lines, except where a joined cell covers them.
        const inside = new Set(r.cells.flatMap((c) => Array.from({ length: (c.span ?? 1) - 1 }, (_, i) => c.col + 1 + i)));
        doc.rect(left, y, total, h).stroke();
        edge.forEach((x, i) => { if (!inside.has(i)) doc.moveTo(x, y).lineTo(x, y + h).stroke(); });
      } else if (r.rule) doc.moveTo(left, y + h).lineTo(left + total, y + h).stroke();
      for (const c of r.cells) {
        const text = show(c);
        const x = edge[c.col] + PAD, right = edge[c.col + (c.span ?? 1)] - PAD, room = roomFor(g, r, c);
        const put = (s: string, align: Cell["align"], size: number) => {
          const tw = textWidth(doc, s, { size, bold: c.bold });
          const at = align === "right" ? right - tw : align === "center" ? (x + right - tw) / 2 : x;
          drawText(doc, s, at, mid + (CAP / 2) * size - ascent(doc, c.bold) * size, { size, bold: c.bold, color: "#000000" });
        };
        const all = c.label ? `${c.label} ${text}`.trim() : text;
        if (!all) continue;
        const full = c.size ?? g.fontSize, need = textWidth(doc, all, { size: full, bold: c.bold });
        if (c.clip && need > room) {
          doc.save().rect(edge[c.col], y, room + 2 * PAD, h).clip();
          put(all, "left", full);
          doc.restore();
          continue;
        }
        const size = need > room ? (full * room) / need : full;
        if (c.label) { put(c.label, "left", size); if (text) put(text, "right", size); } else put(text, c.align, size);
      }
    };

    paginate(g).forEach((blocks, p) => {
      doc.addPage();
      let y = g.margin.top;
      for (const r of headerOf(g, p)) { draw(r, y); y += r.h ?? g.rowHeight; }
      for (const r of blocks.flat()) { draw(r, y); y += r.h ?? g.rowHeight; }
    });
    doc.end();
  });
}
