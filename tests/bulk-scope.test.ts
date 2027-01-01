import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import { scopeIds } from "@/lib/access";
import { makeEmployee, ADMIN, HR } from "./helpers";

describe("scopeIds", () => {
  it("keeps only the people on the user's own side, and drops bad ids", async () => {
    const e = await makeEmployee();
    const hr = await prisma.hrEmployee.create({ data: { empCode: `H${e.empCode}`, name: e.name, sourceEmployeeId: e.id } });
    expect(await scopeIds(ADMIN, [e.id, -1, 0, 99999999])).toEqual([e.id]);
    expect(await scopeIds(HR, [hr.id, 99999999])).toEqual([hr.id]);
    expect(await scopeIds(ADMIN, [])).toEqual([]);
  });
});
