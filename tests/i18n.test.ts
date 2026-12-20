import { describe, it, expect } from "vitest";
import { toLang, LANGS, LANG_NAMES } from "@/i18n/langs";
import { t, monthIn, MESSAGES, viaIn } from "@/i18n";

describe("language helpers", () => {
  it("toLang reads codes and names in any case and falls back", () => {
    expect(toLang("HI", "en")).toBe("hi");
    expect(toLang("Punjabi", "en")).toBe("pa");
    expect(toLang("english", "hi")).toBe("en");
    expect(toLang("fr", "pa")).toBe("pa");
    expect(toLang(null, "en")).toBe("en");
    expect(toLang("", "hi")).toBe("hi");
  });

  it("names every language in its own script", () => {
    expect(LANGS).toEqual(["en", "hi", "pa"]);
    expect(LANG_NAMES).toEqual({ en: "English", hi: "हिन्दी", pa: "ਪੰਜਾਬੀ" });
  });

  it("translates a slip phrase", () => {
    expect(t("hi", "slip.netPay")).toBe("शुद्ध वेतन");
    expect(t("pa", "slip.netPay")).toBe("ਕੁੱਲ ਤਨਖਾਹ");
    expect(t("en", "slip.netPay")).toBe("Net pay");
  });

  it("fills placeholders", () => {
    expect(t("en", "slip.paidDays", { paid: 26, days: 31 })).toBe("26 of 31");
  });

  it("names months in each language with 0-9 digits", () => {
    expect(monthIn("hi", 2026, 12)).toBe("दिसंबर 2026");
    expect(monthIn("pa", 2026, 12)).toBe("ਦਸੰਬਰ 2026");
    expect(monthIn("en", 2026, 12)).toBe("December 2026");
  });

  it("every phrase has all three languages", () => {
    for (const [key, p] of Object.entries(MESSAGES)) {
      for (const l of LANGS) {
        expect(typeof p[l] === "string" && p[l].trim().length > 0, `${key}.${l}`).toBe(true);
      }
    }
  });

  it("names the punch method in the language and keeps unknown codes", () => {
    expect(viaIn("hi", "Face")).toBe("चेहरा");
    expect(viaIn("pa", "Finger")).toBe("ਉਂਗਲ");
    expect(viaIn("en", "Card")).toBe("Card");
    expect(viaIn("hi", "Code 9")).toBe("Code 9");
  });

  it("Hindi phrases are in Devanagari and Punjabi in Gurmukhi", () => {
    const ABBR = /\{\w+\}|\b(PF|ESI|IP|UAN|OT|IFSC|LWF|PAN|ECR|eSSL|EN|DA|HRA|EMI|P|A|HD|L|WO|H|MP)\b/g;
    const rest = (s: string) => s.replace(ABBR, "");
    for (const [key, p] of Object.entries(MESSAGES)) {
      if (/[A-Za-z]/.test(rest(p.hi)) || /[\u0900-\u097F]/.test(p.hi) || /[A-Za-z]/.test(rest(p.en))) {
        expect(/[\u0900-\u097F]/.test(p.hi), `${key}.hi = ${p.hi}`).toBe(true);
        expect(/[\u0A00-\u0A7F]/.test(p.pa), `${key}.pa = ${p.pa}`).toBe(true);
      }
    }
  });
});
