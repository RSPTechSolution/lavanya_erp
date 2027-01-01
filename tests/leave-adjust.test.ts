import { describe, it, expect, vi, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { loadBalances } from "@/lib/leave/balance";
import { makeEmployee, ADMIN, HR } from "./helpers";

const session = vi.hoisted(() => ({ user: null as null | { id: number; name: string; role: "ADMIN" | "HR" } }));
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<object>()),
  getSessionUser: async () => session.user,
  requireUser: async () => session.user,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); }, notFound: () => { throw new Error("NOT FOUND"); } }));

const { adjustLeaveAction } = await import("@/app/(app)/employees/actions");

const form = (o: Record<string, string | number>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, String(v)); return f; };
beforeEach(() => { session.user = ADMIN; });

describe("adjustLeaveAction", () => {
  it("adds days to the Admin balance, leaves HR's alone, and audits it", async () => {
    const cl = (await prisma.leaveType.findUnique({ where: { code: "CL" } }))!;
    const e = await makeEmployee();
    const hr = await prisma.hrEmployee.create({ data: { empCode: `H${e.empCode}`, name: e.name, sourceEmployeeId: e.id } });
    const r = await adjustLeaveAction(undefined, form({ employeeId: e.id, leaveTypeId: cl.id, year: 2045, days: 3, reason: "Opening balance" }));
    expect(r?.ok).toBeTruthy();
    expect((await loadBalances("ADMIN", [e.id], 2045)).get(e.id)!.get(cl.id)).toMatchObject({ adjusted: 3, balance: 10 });
    expect((await loadBalances("HR", [hr.id], 2045)).get(hr.id)!.get(cl.id)!.adjusted).toBe(0);
    expect(await prisma.auditLog.findFirst({ where: { entity: "LeaveAdjustment", entityId: e.id } })).not.toBeNull();
  });

  it("adjusts the HR balance when HR does it", async () => {
    const cl = (await prisma.leaveType.findUnique({ where: { code: "CL" } }))!;
    const e = await makeEmployee();
    const hr = await prisma.hrEmployee.create({ data: { empCode: `H${e.empCode}`, name: e.name, sourceEmployeeId: e.id } });
    session.user = HR;
    await adjustLeaveAction(undefined, form({ employeeId: hr.id, leaveTypeId: cl.id, year: 2045, days: -1.5, reason: "Taken before the app" }));
    expect((await loadBalances("HR", [hr.id], 2045)).get(hr.id)!.get(cl.id)!.balance).toBe(5.5);
    expect((await loadBalances("ADMIN", [e.id], 2045)).get(e.id)!.get(cl.id)!.balance).toBe(7);
  });

  it("refuses a short reason and days that are not whole or half", async () => {
    const cl = (await prisma.leaveType.findUnique({ where: { code: "CL" } }))!;
    const e = await makeEmployee();
    expect((await adjustLeaveAction(undefined, form({ employeeId: e.id, leaveTypeId: cl.id, year: 2045, days: 2, reason: "ok" })))?.error).toBeTruthy();
    expect((await adjustLeaveAction(undefined, form({ employeeId: e.id, leaveTypeId: cl.id, year: 2045, days: 0.3, reason: "Opening balance" })))?.error).toBeTruthy();
    expect(await prisma.leaveAdjustment.count({ where: { employeeId: e.id } })).toBe(0);
  });
});
