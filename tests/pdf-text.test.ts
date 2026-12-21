import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import path from "node:path";
import PDFDocument from "pdfkit";
import { splitRuns, registerFonts, drawText, runsFor, baselineShift, fitText, textWidth } from "@/lib/reports/pdfText";

const require = createRequire(import.meta.url);
// fontkit comes with pdfkit; used here to check how the fonts lay out joined letters.
const fontkit = require("fontkit") as {
  openSync(p: string): { layout(s: string): { glyphs: { codePoints: number[] }[] } };
};
const FONTS = path.join(process.cwd(), "assets", "fonts");

function pdfOf(draw: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    registerFonts(doc);
    draw(doc);
    doc.end();
  });
}

describe("splitRuns", () => {
  it("splits a Hindi label from an English name", () => {
    expect(splitRuns("नाम: Ram Kumar")).toEqual([
      { script: "deva", text: "नाम: " },
      { script: "latin", text: "Ram Kumar" },
    ]);
  });

  it("keeps an all-English line as one run", () => {
    expect(splitRuns("IFSC PUNB0123400")).toEqual([{ script: "latin", text: "IFSC PUNB0123400" }]);
  });

  it("lets digits and signs join the run before them", () => {
    expect(splitRuns("ਕੁੱਲ ₹ 12,000")).toEqual([{ script: "guru", text: "ਕੁੱਲ ₹ 12,000" }]);
  });

  it("lets leading digits join the run after them", () => {
    expect(splitRuns("26 दिन")).toEqual([{ script: "deva", text: "26 दिन" }]);
  });

  it("gives nothing for an empty string", () => {
    expect(splitRuns("")).toEqual([]);
  });
});

describe("drawText", () => {
  it("a PDF with all three scripts embeds the three fonts", async () => {
    const pdf = await pdfOf((doc) => drawText(doc, "शुद्ध वेतन ਕੁੱਲ ਤਨਖਾਹ Net pay", 40, 40, { size: 12 }));
    const s = pdf.toString("latin1");
    expect(s).toContain("NotoSansDevanagari");
    expect(s).toContain("NotoSansGurmukhi");
    expect(s).toContain("NotoSans-");
  });

  it("right-aligned and bold text draws without error", async () => {
    const pdf = await pdfOf((doc) => drawText(doc, "कुल ₹ 12,000", 40, 40, { size: 10, bold: true, width: 200, align: "right" }));
    expect(pdf.toString("latin1")).toContain("NotoSansDevanagari-Bold");
  });
});

describe("fitText", () => {
  it("leaves text that fits alone", async () => {
    await pdfOf((doc) => expect(fitText(doc, "PNB", { size: 10, bold: true }, 170)).toEqual({ text: "PNB", size: 10 }));
  });
  it("shrinks, then shortens with an ellipsis, a value too long for its column", async () => {
    await pdfOf((doc) => {
      const mid = fitText(doc, "State Bank of India, Model Town", { size: 10, bold: true }, 150);
      expect(mid.size).toBeLessThan(10);
      expect(mid.text).toBe("State Bank of India, Model Town");
      expect(textWidth(doc, mid.text, { size: mid.size, bold: true })).toBeLessThanOrEqual(150);
      const long = fitText(doc, "Punjab National Bank, Industrial Area Phase Two, Ludhiana", { size: 10, bold: true }, 170);
      expect(long.text.endsWith("…")).toBe(true);
      expect(textWidth(doc, long.text, { size: long.size, bold: true })).toBeLessThanOrEqual(170);
      const hi = fitText(doc, "मुख्य उत्पादन विभाग, फोर्जिंग और हीट ट्रीटमेंट यूनिट", { size: 10, bold: true }, 170);
      expect(textWidth(doc, hi.text, { size: hi.size, bold: true })).toBeLessThanOrEqual(170);
    });
  });
});

describe("runsFor", () => {
  it("moves a sign the Hindi font lacks into a Latin run", async () => {
    await pdfOf((doc) => {
      expect(runsFor(doc, "वेतन पर्ची · दिसंबर", false)).toEqual([
        { script: "deva", text: "वेतन पर्ची " },
        { script: "latin", text: "·" },
        { script: "deva", text: " दिसंबर" },
      ]);
    });
  });

  it("puts every font on the same baseline", async () => {
    await pdfOf((doc) => {
      // Latin is the reference; Indian-script fonts have a taller ascender, so they move to share its baseline.
      expect(baselineShift(doc, "latin", 10)).toBe(0);
      expect(baselineShift(doc, "deva", 10)).not.toBe(0);
    });
  });
});

describe("shaping (fontkit)", () => {
  const deva = () => fontkit.openSync(path.join(FONTS, "NotoSansDevanagari-Regular.ttf"));
  const guru = () => fontkit.openSync(path.join(FONTS, "NotoSansGurmukhi-Regular.ttf"));

  it("puts the Hindi i-matra before the consonant", () => {
    expect(deva().layout("कि").glyphs[0].codePoints).toContain(0x093f);
  });

  it("puts the Punjabi i-matra before the consonant", () => {
    expect(guru().layout("ਕਿ").glyphs[0].codePoints).toContain(0x0a3f);
  });

  it("joins the conjunct क्ष", () => {
    expect(deva().layout("क्ष").glyphs.length).toBeLessThan(3);
  });

  it("forms the reph in र्क", () => {
    expect(deva().layout("र्क").glyphs.length).toBeLessThan(3);
  });
});
