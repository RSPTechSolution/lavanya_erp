import { describe, it, expect, vi, beforeEach } from "vitest";
import { ADMIN, HR } from "./helpers";

const session = vi.hoisted(() => ({ user: null as null | { id: number; name: string; role: "ADMIN" | "HR" } }));
vi.mock("@/lib/session", async (orig) => {
  const real = await orig<typeof import("@/lib/session")>();
  return {
    ...real,
    getSessionUser: async () => session.user,
    requireUser: async () => session.user,
    requireAdmin: async () => {
      if (session.user?.role !== "ADMIN") throw new real.ForbiddenError();
      return session.user;
    },
  };
});
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { importAttendance, importHrPdfAttendance } = await import("@/app/(app)/attendance/import/actions");

const withFile = (name: string, body: string) => { const f = new FormData(); f.set("file", new File([body], name)); return f; };
beforeEach(() => { session.user = HR; });

describe("attendance import actions", () => {
  it("let HR import a month sheet (a bad file gets an answer, not a refusal)", async () => {
    const r = await importAttendance(undefined, withFile("month.xlsx", "not a workbook"));
    expect(r.errors?.length).toBeGreaterThan(0);
  });

  it("keep the muster roll PDF import for the admin only", async () => {
    await expect(importHrPdfAttendance(undefined, withFile("muster.pdf", "%PDF"))).rejects.toThrow();
  });

  it("still let the admin import a month sheet", async () => {
    session.user = ADMIN;
    const r = await importAttendance(undefined, withFile("month.xlsx", "not a workbook"));
    expect(r.errors?.length).toBeGreaterThan(0);
  });
});
