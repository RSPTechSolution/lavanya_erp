import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Lang } from "@/i18n/langs";

// Record every piece of text the slip draws, with the page it lands on.
const drawn: { page: unknown; text: string }[] = [];
vi.mock("@/lib/reports/pdfText", async (orig) => {
  const m = await orig<typeof import("@/lib/reports/pdfText")>();
  return {
    ...m,
    drawText: (doc: PDFKit.PDFDocument, text: string, ...rest: [number, number, import("@/lib/reports/pdfText").DrawOpts]) => {
      drawn.push({ page: doc.page, text });
      return m.drawText(doc, text, ...rest);
    },
  };
});

const { buildSlipPdf } = await import("@/lib/reports/slipPdf");
const { slipLangFor } = await import("@/i18n/server");

const base = {
  empCode: "1007", name: "Ravi Kumar", department: "Forging", designation: "Fitter", uan: "100123456789", esiIp: "1234567890",
  bankName: "PNB", accountNo: "1234567890", ifsc: "PUNB0123400",
  daysInMonth: 31, paidDays: 26, basic: 10000, da: 2000, hra: 3000, conveyance: 0, otherAllowance: 1000, otPay: 0, gross: 16000,
  pfEmployee: 1440, esiEmployee: 120, lwfEmployee: 5, loanDeduction: 0, advanceDeduction: 0, otherDeduction: 0, totalDeductions: 1565, netPay: 14435,
};
const company = { name: "Lavanya International", address: "Punjab" };
const period = { year: 2026, month: 12 };
const slip = (lang: Lang, extra: Partial<typeof base> = {}) => ({ ...base, ...extra, lang });
const pages = () => {
  const order: unknown[] = [];
  for (const d of drawn) if (!order.includes(d.page)) order.push(d.page);
  return order.map((p) => drawn.filter((d) => d.page === p).map((d) => d.text));
};

beforeEach(() => {
  drawn.length = 0;
});

describe("salary slip languages", () => {
  it("a Hindi slip prints Hindi labels and embeds the Devanagari font", async () => {
    const pdf = await buildSlipPdf(company, period, [slip("hi")]);
    expect(pdf.toString("latin1")).toContain("NotoSansDevanagari");
    const texts = pages()[0];
    expect(texts).toContain("शुद्ध वेतन");
    expect(texts).toContain("वेतन पर्ची · दिसंबर 2026");
    expect(texts).toContain("31 में से 26");
  });

  it("an English slip with a Punjabi name embeds Gurmukhi for the name", async () => {
    const pdf = await buildSlipPdf(company, period, [slip("en", { name: "ਗੁਰਪ੍ਰੀਤ ਸਿੰਘ" })]);
    expect(pdf.toString("latin1")).toContain("NotoSansGurmukhi");
    const texts = pages()[0];
    expect(texts).toContain("Net pay");
    expect(texts).toContain("ਗੁਰਪ੍ਰੀਤ ਸਿੰਘ");
  });

  it("all slips: each page in its own language", async () => {
    await buildSlipPdf(company, period, [slip("hi"), slip("pa", { empCode: "1008" })]);
    const [p1, p2] = pages();
    expect(p1).toContain("शुद्ध वेतन");
    expect(p1).not.toContain("ਕੁੱਲ ਤਨਖਾਹ");
    expect(p2).toContain("ਕੁੱਲ ਤਨਖਾਹ");
  });

  it("prints amounts with the rupee sign", async () => {
    await buildSlipPdf(company, period, [slip("en")]);
    expect(pages()[0]).toContain("₹ 14,435");
  });

  it("company name and typed values print as entered", async () => {
    await buildSlipPdf(company, period, [slip("pa")]);
    const texts = pages()[0];
    expect(texts).toContain("Lavanya International");
    expect(texts).toContain("PUNB0123400");
  });
});

describe("which language a slip download uses", () => {
  it("a bad ?lang falls back to the employee's slip language", () => {
    expect(slipLangFor("fr", { slipLanguage: "pa" }, {})).toBe("pa");
    expect(slipLangFor(null, { slipLanguage: null }, { "slip.language": "hi" })).toBe("hi");
    expect(slipLangFor("en", { slipLanguage: "pa" }, {})).toBe("en");
  });
});
