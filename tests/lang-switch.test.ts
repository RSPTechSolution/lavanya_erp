import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import { saveUserLanguage } from "@/i18n/server";
import { HR } from "./helpers";

describe("saving a user's screen language", () => {
  it("saves a chosen language on the user", async () => {
    expect(await saveUserLanguage(HR.id, "pa")).toBe("pa");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: HR.id } })).language).toBe("pa");
  });

  it("an unknown value saves nothing, which means the company default", async () => {
    await saveUserLanguage(HR.id, "hi");
    expect(await saveUserLanguage(HR.id, "xx")).toBeNull();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: HR.id } })).language).toBeNull();
  });

  it("writes an audit row", async () => {
    await saveUserLanguage(HR.id, "en");
    const a = await prisma.auditLog.findFirst({ where: { entity: "User", entityId: HR.id }, orderBy: { id: "desc" } });
    expect(a?.changes).toContain("language");
  });
});
