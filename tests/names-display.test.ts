import { describe, it, expect, afterAll } from "vitest";
// Names and departments in the chosen language, English when a translation is missing.
import { prisma } from "@/lib/db";
import { loadTerms, personIn, termIn, localizeRows, type Terms } from "@/lib/names/display";

const none: Terms = new Map();

afterAll(async () => {
  await prisma.term.deleteMany({ where: { kind: "department", en: "production" } });
});

describe("a person's names", () => {
  it("uses the Hindi name in Hindi and the English one in English", () => {
    expect(personIn("hi", { name: "RAM", nameHi: "राम" }, none).name).toBe("राम");
    expect(personIn("en", { name: "RAM", nameHi: "राम" }, none).name).toBe("RAM");
  });

  it("shows English, not Hindi, when the Punjabi name is missing", () => {
    expect(personIn("pa", { name: "RAM", nameHi: "राम", namePa: null }, none).name).toBe("RAM");
    expect(personIn("pa", { name: "RAM", nameHi: "राम", namePa: "  " }, none).name).toBe("RAM");
    expect(personIn("pa", { name: "RAM", namePa: "ਰਾਮ" }, none).name).toBe("ਰਾਮ");
  });

  it("does the same for the father's name", () => {
    const p = { name: "RAM", fatherName: "MOHAN", fatherNameHi: "मोहन", fatherNamePa: null };
    expect(personIn("hi", p, none).fatherName).toBe("मोहन");
    expect(personIn("en", p, none).fatherName).toBe("MOHAN");
    expect(personIn("pa", p, none).fatherName).toBe("MOHAN");
  });

  it("keeps every other field and does not change the row it was given", () => {
    const p = { id: 7, empCode: "E7", name: "RAM", nameHi: "राम", department: null };
    const out = personIn("hi", p, none);
    expect(out).toMatchObject({ id: 7, empCode: "E7", name: "राम", department: null });
    expect(p.name).toBe("RAM");
  });

  it("does a whole list, each row in its own language", () => {
    const rows = [{ name: "RAM", nameHi: "राम", lang: "hi" as const }, { name: "SHYAM", nameHi: "श्याम", lang: "en" as const }];
    expect(localizeRows(rows, (r) => r.lang, none).map((r) => r.name)).toEqual(["राम", "SHYAM"]);
  });
});

describe("departments and designations", () => {
  it("knows common words without anything saved", async () => {
    const terms = await loadTerms();
    expect(termIn("hi", "department", "Production", terms)).toBe("उत्पादन");
    expect(termIn("pa", "department", "Production", terms)).toBe("ਉਤਪਾਦਨ");
    expect(termIn("en", "department", "Production", terms)).toBe("Production");
  });

  it("matches the word whatever its case or spaces", async () => {
    const terms = await loadTerms();
    expect(termIn("hi", "department", " production ", terms)).toBe("उत्पादन");
    expect(termIn("hi", "department", "PRODUCTION", terms)).toBe("उत्पादन");
  });

  it("shows the English word when a saved row leaves the translation empty", async () => {
    await prisma.term.create({ data: { kind: "department", en: "production", hi: null, pa: "ਪ੍ਰੋਡਕਸ਼ਨ" } });
    const terms = await loadTerms();
    expect(termIn("hi", "department", "Production", terms)).toBe("Production");
    expect(termIn("pa", "department", "Production", terms)).toBe("ਪ੍ਰੋਡਕਸ਼ਨ");
  });

  it("leaves an unknown word in English and an empty one empty", async () => {
    const terms = await loadTerms();
    expect(termIn("hi", "department", "Tool Room", terms)).toBe("Tool Room");
    expect(termIn("hi", "department", null, terms)).toBeNull();
  });

  it("puts the department and designation into a person's row", () => {
    const terms: Terms = new Map([["designation:helper", { hi: "हेल्पर", pa: null }]]);
    const out = personIn("hi", { name: "RAM", department: "Tool Room", designation: "Helper" }, terms);
    expect(out).toMatchObject({ department: "Tool Room", designation: "हेल्पर" });
  });
});
