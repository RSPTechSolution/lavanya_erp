import { describe, it, expect, vi, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { makeEmployee, ADMIN, HR } from "./helpers";

const session = vi.hoisted(() => ({ user: null as null | { id: number; name: string; role: "ADMIN" | "HR" } }));
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<object>()),
  getSessionUser: async () => session.user,
  requireUser: async () => session.user,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); } }));

const { saveLeaveTypeAction, deleteLeaveTypeAction } = await import("@/app/(app)/leave/actions");

const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
beforeEach(() => { session.user = ADMIN; });

describe("saveLeaveTypeAction", () => {
  it("lets the admin add a type", async () => {
    const r = await saveLeaveTypeAction(undefined, form({ code: "ACA", nameEn: "Action Leave", quota: "4", carryMax: "2" }));
    expect(r).toMatchObject({ ok: expect.any(String) });
    expect(await prisma.leaveType.findUnique({ where: { code: "ACA" } })).toMatchObject({ quota: 4, carryMax: 2 });
  });

  it("refuses HR, and changes nothing", async () => {
    session.user = HR;
    const r = await saveLeaveTypeAction(undefined, form({ code: "ACB", nameEn: "HR Leave", quota: "4", carryMax: "0" }));
    expect(r?.error).toBeTruthy();
    expect(await prisma.leaveType.findUnique({ where: { code: "ACB" } })).toBeNull();
  });

  it("says what is wrong with the input", async () => {
    const r = await saveLeaveTypeAction(undefined, form({ code: "CL", nameEn: "Dup", quota: "4", carryMax: "0" }));
    expect(r?.error).toBeTruthy();
  });
});

describe("deleteLeaveTypeAction", () => {
  it("turns its days into Leave without a type, audits it, and goes back to the list", async () => {
    await saveLeaveTypeAction(undefined, form({ code: "ACD", nameEn: "Doomed Leave", quota: "4", carryMax: "0" }));
    const t = (await prisma.leaveType.findUnique({ where: { code: "ACD" } }))!;
    const e = await makeEmployee();
    const d = await prisma.attendanceDay.create({ data: { employeeId: e.id, date: "2044-05-03", status: "L", leaveTypeId: t.id, manualOverride: true } });
    await expect(deleteLeaveTypeAction(form({ id: String(t.id) }))).rejects.toThrow("REDIRECT /leave?deleted=ACD&days=1");
    expect(await prisma.attendanceDay.findUnique({ where: { id: d.id } })).toMatchObject({ status: "L", leaveTypeId: null });
    const a = await prisma.auditLog.findFirst({ where: { entity: "LeaveType", entityId: t.id, action: "DELETE" } });
    expect(a).not.toBeNull();
  });

  it("refuses HR", async () => {
    const t = (await prisma.leaveType.findUnique({ where: { code: "CL" } }))!;
    session.user = HR;
    await expect(deleteLeaveTypeAction(form({ id: String(t.id) }))).rejects.toThrow();
    expect(await prisma.leaveType.findUnique({ where: { id: t.id } })).not.toBeNull();
  });
});
