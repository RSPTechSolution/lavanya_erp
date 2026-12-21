import { existsSync } from "node:fs";
import path from "node:path";

/** Which bundled font a piece of text needs. */
export type Script = "latin" | "deva" | "guru";

export type Run = { script: Script; text: string };

function scriptOf(ch: string): Script | null {
  const c = ch.codePointAt(0)!;
  if ((c >= 0x0900 && c <= 0x097f) || (c >= 0xa8e0 && c <= 0xa8ff)) return "deva";
  if (c >= 0x0a00 && c <= 0x0a7f) return "guru";
  // Spaces, digits, punctuation and signs belong to whichever run they sit in.
  if (/[\p{L}]/u.test(ch)) return "latin";
  return null;
}

/**
 * Splits text into runs of one script each. Neutral characters (spaces, digits, punctuation, ₹)
 * join the run before them; at the start of the text they join the run after them.
 */
export function splitRuns(text: string): Run[] {
  const runs: Run[] = [];
  let lead = "";
  for (const ch of text) {
    const s = scriptOf(ch);
    const last = runs[runs.length - 1];
    if (s === null) {
      if (last) last.text += ch;
      else lead += ch;
    } else if (last && last.script === s) {
      last.text += ch;
    } else {
      runs.push({ script: s, text: lead + ch });
      lead = "";
    }
  }
  if (lead) runs.push({ script: "latin", text: lead });
  return runs;
}

const FILES: Record<string, string> = {
  latin: "NotoSans-Regular.ttf",
  "latin-b": "NotoSans-Bold.ttf",
  deva: "NotoSansDevanagari-Regular.ttf",
  "deva-b": "NotoSansDevanagari-Bold.ttf",
  guru: "NotoSansGurmukhi-Regular.ttf",
  "guru-b": "NotoSansGurmukhi-Bold.ttf",
};

export function fontPath(file: string): string {
  return path.join(process.cwd(), "assets", "fonts", file);
}

type FontPair = { regular: string; bold: string };

/** Files of a font that comes with Windows; undefined where it is not installed. They may not be shipped with the app. */
export function systemFont(name: "Calibri" | "Tahoma"): FontPair | undefined {
  const dir = path.join(process.env.WINDIR ?? "C:\\Windows", "Fonts");
  const [r, b] = name === "Calibri" ? ["calibri.ttf", "calibrib.ttf"] : ["tahoma.ttf", "tahomabd.ttf"];
  const pair = { regular: path.join(dir, r), bold: path.join(dir, b) };
  return existsSync(pair.regular) && existsSync(pair.bold) ? pair : undefined;
}

/** Registers the fonts as latin, latin-b, deva, deva-b, guru, guru-b: the bundled Noto fonts, or `latin` for Latin text. */
export function registerFonts(doc: PDFKit.PDFDocument, latin?: FontPair): void {
  for (const [name, file] of Object.entries(FILES)) doc.registerFont(name, fontPath(file));
  if (latin) { doc.registerFont("latin", latin.regular); doc.registerFont("latin-b", latin.bold); }
}

export type DrawOpts = { size: number; bold?: boolean; color?: string; width?: number; align?: "left" | "right" };

const fontFor = (script: Script, bold?: boolean) => (bold ? `${script}-b` : script);

// pdfkit keeps the current font on the document; these are its fields we read.
type PdfFont = { ascender: number; font?: { hasGlyphForCodePoint(cp: number): boolean } };
const currentFont = (doc: PDFKit.PDFDocument) => (doc as unknown as { _font: PdfFont })._font;

/**
 * splitRuns, then any character the run's font has no glyph for (e.g. "·" in Noto Sans Devanagari)
 * is moved into a Latin run, so nothing prints as a box.
 */
export function runsFor(doc: PDFKit.PDFDocument, text: string, bold: boolean | undefined): Run[] {
  const out: Run[] = [];
  const push = (script: Script, ch: string) => {
    const last = out[out.length - 1];
    if (last && last.script === script) last.text += ch;
    else out.push({ script, text: ch });
  };
  for (const r of splitRuns(text)) {
    if (r.script === "latin") { push("latin", r.text); continue; }
    const f = currentFont(doc.font(fontFor(r.script, bold))).font;
    for (const ch of r.text) push(!f || f.hasGlyphForCodePoint(ch.codePointAt(0)!) ? r.script : "latin", ch);
  }
  return out;
}

/** Whether the registered font for this script has a glyph for every character of `chars`. */
export function hasGlyph(doc: PDFKit.PDFDocument, script: Script, chars: string, bold?: boolean): boolean {
  const f = currentFont(doc.font(fontFor(script, bold))).font;
  return !!f && [...chars].every((c) => f.hasGlyphForCodePoint(c.codePointAt(0)!));
}

/** How far to move a run of this script so its baseline matches Latin text drawn at the same y. */
export function baselineShift(doc: PDFKit.PDFDocument, script: Script, size: number, bold?: boolean): number {
  if (script === "latin") return 0;
  const latin = currentFont(doc.font(fontFor("latin", bold))).ascender;
  const own = currentFont(doc.font(fontFor(script, bold))).ascender;
  return ((latin - own) * size) / 1000;
}

/** Latin letters print one by one, as Excel prints them: Calibri would join "ti". Indian scripts need their joins. */
const plain = (script: Script) => (script === "latin" ? { features: { liga: false } as unknown as PDFKit.Mixins.OpenTypeFeatures[] } : {});

/** Width of the text as drawText would draw it. */
export function textWidth(doc: PDFKit.PDFDocument, text: string, opts: { size: number; bold?: boolean }): number {
  let w = 0;
  for (const r of runsFor(doc, text, opts.bold)) w += doc.font(fontFor(r.script, opts.bold)).fontSize(opts.size).widthOfString(r.text, plain(r.script));
  return w;
}

/**
 * Makes `text` fit in `maxWidth` on one line: first a smaller size (down to 80%), then cut at a whole letter with "…".
 * Letters are cut as graphemes, so a Hindi or Punjabi vowel sign never loses its consonant.
 */
export function fitText(doc: PDFKit.PDFDocument, text: string, opts: { size: number; bold?: boolean }, maxWidth: number): { text: string; size: number } {
  if (textWidth(doc, text, opts) <= maxWidth) return { text, size: opts.size };
  const min = Math.round(opts.size * 0.8 * 2) / 2;
  for (let size = opts.size - 0.5; size >= min; size -= 0.5) {
    if (textWidth(doc, text, { ...opts, size }) <= maxWidth) return { text, size };
  }
  const letters = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].map((s) => s.segment);
  for (let n = letters.length - 1; n > 0; n--) {
    const cut = letters.slice(0, n).join("").trimEnd() + "…";
    if (textWidth(doc, cut, { ...opts, size: min }) <= maxWidth) return { text: cut, size: min };
  }
  return { text: "…", size: min };
}

/** Draws text on one line, each run in the font of its script. Registered fonts are required (registerFonts). */
export function drawText(doc: PDFKit.PDFDocument, text: string, x: number, y: number, opts: DrawOpts): void {
  const runs = runsFor(doc, text, opts.bold);
  if (!runs.length) return;
  let cx = x;
  if (opts.align === "right" && opts.width !== undefined) cx = x + opts.width - textWidth(doc, text, opts);
  if (opts.color) doc.fillColor(opts.color);
  for (const r of runs) {
    const dy = baselineShift(doc, r.script, opts.size, opts.bold);
    doc.font(fontFor(r.script, opts.bold)).fontSize(opts.size);
    doc.text(r.text, cx, y + dy, { lineBreak: false, ...plain(r.script) });
    cx += doc.widthOfString(r.text, plain(r.script));
  }
}
