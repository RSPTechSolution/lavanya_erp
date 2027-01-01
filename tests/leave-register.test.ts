import { describe, it, expect, vi } from "vitest";
import { prisma } from "@/lib/db";
import { leaveRegisterGrid, loadLeaveRegister } from "@/lib/leave/register";
import { saveLeaveType } from "@/lib/leave/types";
import { makeEmployee, ADMIN } from "./helpers";
import type { Grid } from "@/lib/reports/grid";

const session = vi.hoisted(() => ({ user: null as null | Record<string, unknown> }));
vi.mock("@/lib/session", async (orig) => ({ ...(await orig<object>()), getSessionUser: async () => session.user }));

const texts = (g: Grid) => [...g.header, ...g.blocks.flat()].map((r) => r.cells.map((c) => c.text));
const types = [
  { id: 1, code: "CL", nameEn: "Casual Leave", nameHi: null, namePa: null, quota: 7, carryMax: 0, sort: 1 },
  { id: 2, code: "EL", nameEn: "Earned Leave", nameHi: null, namePa: null, quota: 15, carryMax: 30, sort: 2 },
];

describe("leaveRegisterGrid", () => {
  it("has a column group per type with its five figures, and a row per person", () => {
    const g = leaveRegisterGrid({ company: "Lavanya International", lang: "en", year: 2046, month: null, types, people: [
      { empCode: "T001", name: "Ram Kumar", rows: new Map([[1, { opening: 0, quota: 7, adjusted: 0, taken: 2, balance: 5 }], [2, { opening: 4, quota: 15, adjusted: 1, taken: 3, balance: 17 }]]), dates: "CL 3 Jan, 4 Jan · EL 9 Feb" },
    ] });
    expect(g.landscape).toBe(true);
    const all = texts(g);
    expect(all.flat()).toEqual(expect.arrayContaining(["CL", "EL"]));
    expect(all).toContainEqual(expect.arrayContaining(["Carried", "Quota", "Adj", "Taken", "Left", "Carried", "Quota", "Adj", "Taken", "Left"]));
    expect(all).toContainEqual([1, "T001", "Ram Kumar", 0, 7, 0, 2, 5, 4, 15, 1, 3, 17, "CL 3 Jan, 4 Jan · EL 9 Feb"]);
  });
});

describe("leaveRegisterGrid page width", () => {
  it("fits the A4 landscape page however many leave types there are", () => {
    for (const n of [1, 3, 4, 5, 6, 8]) {
      const many = Array.from({ length: n }, (_, i) => ({ ...types[0], id: i + 1, code: `T${i}` }));
      const g = leaveRegisterGrid({ company: "X", lang: "en", year: 2046, month: null, types: many, people: [] });
      expect(g.cols.reduce((a, b) => a + b, 0), `${n} types`).toBeLessThanOrEqual(806);
    }
  });
});

describe("loadLeaveRegister", () => {
  it("for a month: Taken counts that month only, Left is the balance at its end", async () => {
    const r = await saveLeaveType({ code: "RGA", nameEn: "Register Leave", quota: 10, carryMax: 0 });
    if (!r.ok) throw new Error(r.error);
    const e = await makeEmployee({ empCode: "RG001" });
    await prisma.attendanceDay.createMany({ data: [
      { employeeId: e.id, date: "2046-02-10", status: "L", leaveTypeId: r.id, manualOverride: true },
      { employeeId: e.id, date: "2046-03-03", status: "L", leaveTypeId: r.id, manualOverride: true },
      { employeeId: e.id, date: "2046-03-04", status: "HD", leaveTypeId: r.id, manualOverride: true },
      { employeeId: e.id, date: "2046-04-01", status: "L", leaveTypeId: r.id, manualOverride: true },
    ] });
    const data = await loadLeaveRegister(ADMIN, 2046, 3, "en");
    const me = data.people.find((p) => p.empCode === "RG001")!;
    expect(me.rows.get(r.id)).toMatchObject({ quota: 10, taken: 1.5, balance: 7.5 });
    expect(me.dates).toContain("RGA");
  });
});

describe("the register's address", () => {
  it("asks for a sign-in and a real year", async () => {
    const { GET } = await import("@/app/api/reports/leave/[file]/route");
    const call = (q: string) => GET(new Request(`http://x/api/reports/leave/register.xlsx?${q}`), { params: Promise.resolve({ file: "register.xlsx" }) });
    session.user = null;
    expect((await call("year=2046")).status).toBe(401);
    session.user = ADMIN;
    expect((await call("year=20x1")).status).toBe(400);
    const ok = await call("year=2046&month=03");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Content-Disposition")).toContain("leave-register-2046-03.xlsx");
  });
});
