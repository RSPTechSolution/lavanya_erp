import { describe, it, expect, beforeEach } from "vitest";
// The Settings list of departments and designations with their Hindi and Punjabi words.
import { prisma } from "@/lib/db";
import { termRows, saveTerms } from "@/lib/names/terms";
import { loadTerms, termIn } from "@/lib/names/display";

beforeEach(async () => {
  await prisma.term.deleteMany();
  await prisma.employee.updateMany({ data: { department: null, designation: null } });
  await prisma.hrEmployee.updateMany({ data: { department: null, designation: null } });
});
const code = () => `TR${Date.now()}${Math.floor(Math.random() * 1000)}`;

describe("termRows", () => {
  it("lists one row for a department however it is written, with the known words filled", async () => {
    await prisma.employee.create({ data: { empCode: code(), name: "A", department: "Production" } });
    await prisma.hrEmployee.create({ data: { empCode: code(), name: "B", department: "production " } });
    const rows = (await termRows()).filter((r) => r.kind === "department");
    expect(rows).toEqual([{ kind: "department", en: "Production", hi: "उत्पादन", pa: "ਉਤਪਾਦਨ" }]);
  });

  it("leaves the boxes empty for a word it does not know", async () => {
    await prisma.employee.create({ data: { empCode: code(), name: "A", department: "Tool Room", designation: "Helper" } });
    const rows = await termRows();
    expect(rows).toContainEqual({ kind: "department", en: "Tool Room", hi: "", pa: "" });
    expect(rows).toContainEqual({ kind: "designation", en: "Helper", hi: "सहायक", pa: "ਸਹਾਇਕ" });
    expect(rows.map((r) => r.kind)).toEqual(["department", "designation"]);
  });
});

describe("saveTerms", () => {
  it("shows a saved word in the list and everywhere after", async () => {
    await prisma.employee.create({ data: { empCode: code(), name: "A", department: "Production" } });
    await saveTerms([{ kind: "department", en: "Production", hi: "निर्माण", pa: "ਉਤਪਾਦਨ" }]);
    expect((await termRows()).find((r) => r.en === "Production")?.hi).toBe("निर्माण");
    expect(termIn("hi", "department", "PRODUCTION", await loadTerms())).toBe("निर्माण");
  });

  it("stores an empty box as nothing, so English shows", async () => {
    await saveTerms([{ kind: "department", en: "Production", hi: "उत्पादन", pa: "  " }]);
    expect(await prisma.term.findUniqueOrThrow({ where: { kind_en: { kind: "department", en: "production" } } })).toMatchObject({ hi: "उत्पादन", pa: null });
    expect(termIn("pa", "department", "Production", await loadTerms())).toBe("Production");
  });

  it("updates the one row on a second save", async () => {
    await saveTerms([{ kind: "designation", en: "Fitter", hi: "फिटर", pa: "" }]);
    await saveTerms([{ kind: "designation", en: "fitter ", hi: "फ़िटर", pa: "ਫਿਟਰ" }]);
    expect(await prisma.term.findMany({ where: { kind: "designation" } })).toMatchObject([{ en: "fitter", hi: "फ़िटर", pa: "ਫਿਟਰ" }]);
  });
});
