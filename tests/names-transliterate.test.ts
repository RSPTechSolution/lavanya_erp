import { describe, it, expect } from "vitest";
import { transliterate } from "@/lib/names/transliterate";

describe("transliterate", () => {
  it("writes common names in Hindi and Punjabi", () => {
    expect(transliterate("SHANKAR PRASAD", "hi")).toBe("शंकर प्रसाद");
    expect(transliterate("SHANKAR PRASAD", "pa")).toBe("ਸ਼ੰਕਰ ਪ੍ਰਸਾਦ");
    expect(transliterate("ram kumar", "hi")).toBe("राम कुमार");
    expect(transliterate("SUKHDEV SINGH", "pa")).toBe("ਸੁਖਦੇਵ ਸਿੰਘ");
  });

  it("spells words that are not in the word list by rule", () => {
    expect(transliterate("MOHAN", "hi")).toBe("मोहन");
    expect(transliterate("DEEPAK", "hi")).toBe("दीपक");
    expect(transliterate("DEEPAK", "pa")).toBe("ਦੀਪਕ");
    expect(transliterate("SUKHDEV", "hi")).toBe("सुखदेव");
    expect(transliterate("NEHA", "hi")).toBe("नेहा");
    expect(transliterate("PAPPU", "pa")).toBe("ਪੱਪੂ");
  });

  it("spells common Punjabi and Hindi name endings the usual way", () => {
    expect(transliterate("BALWINDER", "hi")).toBe("बलविंदर");
    expect(transliterate("BALWINDER", "pa")).toBe("ਬਲਵਿੰਦਰ");
    expect(transliterate("JASWINDER", "hi")).toBe("जसविंदर");
    expect(transliterate("SURENDRA", "hi")).toBe("सुरेंद्र");
    expect(transliterate("SWATI", "hi")).toBe("स्वती");
    expect(transliterate("SHASTRI", "hi")).toContain("स्त्री");
  });

  it("uses the word list also for a word with a dot or hyphen attached", () => {
    expect(transliterate("S.SINGH", "pa")).toBe("ਏਸ.ਸਿੰਘ");
    expect(transliterate("SINGH.", "pa")).toBe("ਸਿੰਘ.");
    expect(transliterate("RAM-SINGH", "pa")).toBe("ਰਾਮ-ਸਿੰਘ");
    expect(transliterate("S.SINGH", "hi")).toBe("एस.सिंह");
  });

  it("writes the Punjabi nasal after a vowel at the start of a word with a tippi", () => {
    expect(transliterate("ANKIT", "pa")).toBe("ਅੰਕਿਤ");
    expect(transliterate("INDERJIT", "pa").startsWith("ਇੰ")).toBe(true);
  });

  it("gives nothing for an empty name", () => {
    expect(transliterate("", "hi")).toBe("");
    expect(transliterate("   ", "pa")).toBe("");
  });

  it("keeps initials readable and digits as they are", () => {
    let hi = "";
    expect(() => (hi = transliterate("A.K. SHARMA", "hi"))).not.toThrow();
    expect(hi.endsWith("शर्मा")).toBe(true);
    expect(hi.startsWith("ए.के.")).toBe(true);
    expect(transliterate("RAM-2", "hi")).toContain("2");
    expect(transliterate("A.K. SHARMA", "pa").endsWith("ਸ਼ਰਮਾ")).toBe(true);
  });

  it("writes Hindi only in Devanagari and Punjabi only in Gurmukhi", () => {
    const names = [
      "RAJESH KUMAR", "SURESH YADAV", "MAHESH GUPTA", "ANITA DEVI", "GURPREET KAUR", "HARJEET SINGH", "VIKRAM CHAUHAN",
      "POOJA SHARMA", "AMIT VERMA", "RAVI SHANKAR", "SUNIL PAL", "MANOJ MISHRA", "ARJUN DAS", "KAVITA RANI",
      "BHUPINDER SINGH", "JASWINDER KAUR", "LAXMAN SAH", "OM PRAKASH", "SANJAY CHAND", "DINESH NATH",
    ];
    for (const n of names) {
      expect(transliterate(n, "hi")).toMatch(/^[\u0900-\u097F ]+$/);
      expect(transliterate(n, "pa")).toMatch(/^[\u0A00-\u0A7F ]+$/);
    }
  });
});
