import { describe, it, expect } from "vitest";
import { employeeScope, getEmployeeForUser } from "@/lib/access";
import { makeEmployee, ADMIN, HR } from "./helpers";

describe("employeeScope", () => {
  it("limits HR to PF/ESI covered employees", () => {
    expect(employeeScope(HR)).toEqual({ pfEsiCovered: true });
  });
  it("gives admin every employee", () => {
    expect(employeeScope(ADMIN)).toEqual({});
  });
});

describe("getEmployeeForUser", () => {
  it("returns a covered employee to HR", async () => {
    const e = await makeEmployee({ pfEsiCovered: true });
    expect((await getEmployeeForUser(HR, e.id)).id).toBe(e.id);
  });
  it("hides a non-covered employee from HR", async () => {
    const e = await makeEmployee({ pfEsiCovered: false });
    await expect(getEmployeeForUser(HR, e.id)).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });
  it("shows a non-covered employee to admin", async () => {
    const e = await makeEmployee({ pfEsiCovered: false });
    expect((await getEmployeeForUser(ADMIN, e.id)).id).toBe(e.id);
  });
});
