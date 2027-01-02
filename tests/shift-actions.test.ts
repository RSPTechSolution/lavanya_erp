import { describe, it, expect, vi, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { ADMIN, HR } from "./helpers";

const session = vi.hoisted(() => ({ user: null as null | { id: number; name: string; role: "ADMIN" | "HR" } }));
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<object>()),
  getSessionUser: async () => session.user,
  requireUser: async () => session.user,
  requireAdmin: async () => {
    if (session.user?.role !== "ADMIN") throw new Error("FORBIDDEN");
    return session.user;
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); } }));

const { saveShift, addHoliday, removeHoliday } = await import("@/app/(app)/shifts/actions");

const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const shiftForm = (name: string) => form({ name, start: "08:00", end: "16:00", fullDayHours: "8", halfDayHours: "4", graceMinutes: "10", otAfterHours: "8", breakMinutes: "30" });
beforeEach(() => { session.user = HR; });

describe("shift and holiday actions", () => {
  it("let HR add a shift, audited under HR", async () => {
    const name = `HR Shift ${Date.now()}`;
    try {
      await saveShift(shiftForm(name));
      const s = await prisma.shift.findUnique({ where: { name } });
      expect(s).toMatchObject({ start: "08:00", end: "16:00", graceMinutes: 10 });
      expect(await prisma.auditLog.findFirst({ where: { entity: "Shift", entityId: s!.id, action: "CREATE", userId: HR.id } })).not.toBeNull();
    } finally {
      await prisma.shift.deleteMany({ where: { name } });
    }
  });

  it("let HR add and remove a holiday", async () => {
    const date = "2045-03-14";
    try {
      await addHoliday(form({ date, name: "HR Holiday" }));
      const h = await prisma.holiday.findUnique({ where: { date } });
      expect(h).toMatchObject({ name: "HR Holiday" });
      await removeHoliday(form({ id: String(h!.id) }));
      expect(await prisma.holiday.findUnique({ where: { date } })).toBeNull();
    } finally {
      await prisma.holiday.deleteMany({ where: { date } });
    }
  });

  it("still work for the admin", async () => {
    session.user = ADMIN;
    const date = "2045-03-15";
    try {
      await addHoliday(form({ date, name: "Admin Holiday" }));
      expect(await prisma.holiday.findUnique({ where: { date } })).toMatchObject({ name: "Admin Holiday" });
    } finally {
      await prisma.holiday.deleteMany({ where: { date } });
    }
  });
});
