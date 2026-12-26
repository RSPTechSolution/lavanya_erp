import { describe, it, expect, afterAll } from "vitest";
// Hindi and Punjabi copies of a person's names, and the list of department and designation words.
import { prisma } from "@/lib/db";

const tag = `NS${Date.now()}`;
const names = { nameHi: "राम कुमार", namePa: "ਰਾਮ ਕੁਮਾਰ", fatherNameHi: "मोहन", fatherNamePa: "ਮੋਹਨ" };

afterAll(async () => {
  await prisma.hrEmployee.deleteMany({ where: { empCode: { startsWith: tag } } });
  await prisma.employee.deleteMany({ where: { empCode: { startsWith: tag } } });
  await prisma.term.deleteMany({ where: { en: { startsWith: tag.toLowerCase() } } });
});

describe("name fields in Hindi and Punjabi", () => {
  it("keeps all four on an Admin employee", async () => {
    const e = await prisma.employee.create({ data: { empCode: `${tag}A`, name: "RAM KUMAR", ...names } });
    expect(await prisma.employee.findUniqueOrThrow({ where: { id: e.id } })).toMatchObject(names);
  });

  it("keeps all four on an HR employee", async () => {
    const e = await prisma.hrEmployee.create({ data: { empCode: `${tag}H`, name: "RAM KUMAR", ...names } });
    expect(await prisma.hrEmployee.findUniqueOrThrow({ where: { id: e.id } })).toMatchObject(names);
  });
});

describe("department and designation words", () => {
  it("holds one row per kind and word", async () => {
    const en = `${tag.toLowerCase()} production`;
    await prisma.term.create({ data: { kind: "department", en, hi: "उत्पादन", pa: "ਉਤਪਾਦਨ" } });
    await prisma.term.create({ data: { kind: "designation", en } });
    await expect(prisma.term.create({ data: { kind: "department", en } })).rejects.toThrow();
  });
});
