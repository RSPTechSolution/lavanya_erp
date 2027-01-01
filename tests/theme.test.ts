import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import { toTheme, getTheme, setTheme } from "@/lib/theme";
import { ADMIN } from "./helpers";

describe("theme setting", () => {
  it("reads only known themes, anything else is the classic one", () => {
    expect(toTheme("aurora")).toBe("aurora");
    expect(toTheme("forge")).toBe("forge");
    for (const v of ["Aurora", "x", "", undefined, null, 3]) expect(toTheme(v)).toBe("forge");
  });

  it("saves the theme, audits the change, and falls back to classic on a bad value", async () => {
    try {
      expect(await getTheme()).toBe("forge");
      const before = await prisma.auditLog.count({ where: { entity: "Setting" } });
      expect(await setTheme(ADMIN.id, "aurora")).toBe("aurora");
      expect(await getTheme()).toBe("aurora");
      expect(await prisma.auditLog.count({ where: { entity: "Setting" } })).toBe(before + 1);
      expect(await setTheme(ADMIN.id, "bad")).toBe("forge");
      expect(await getTheme()).toBe("forge");
    } finally {
      await prisma.setting.deleteMany({ where: { key: "ui.theme" } });
    }
  });
});
