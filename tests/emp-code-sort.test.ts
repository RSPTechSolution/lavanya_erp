import { describe, it, expect } from "vitest";
import { compareEmpCode, sortByCode } from "@/lib/empCode";

describe("compareEmpCode", () => {
  it("puts codes in number order, not letter order", () => {
    const codes = ["LI11", "LI102", "LI09", "LI1001", "LI10", "LI2"];
    expect([...codes].sort(compareEmpCode)).toEqual(["LI2", "LI09", "LI10", "LI11", "LI102", "LI1001"]);
  });

  it("keeps codes with the same number but different zeros in a fixed order", () => {
    expect(["LI01", "LI001", "LI1"].sort(compareEmpCode)).toEqual(["LI001", "LI01", "LI1"]);
  });

  it("groups by the letters first, ignoring case", () => {
    expect(["X2", "li3", "LI10", "A9"].sort(compareEmpCode)).toEqual(["A9", "li3", "LI10", "X2"]);
  });
});

describe("sortByCode", () => {
  it("sorts rows by their own code, or by a code found through a getter", () => {
    expect(sortByCode([{ empCode: "LI10" }, { empCode: "LI9" }]).map((r) => r.empCode)).toEqual(["LI9", "LI10"]);
    const slips = [{ employee: { empCode: "LI100" } }, { employee: { empCode: "LI20" } }];
    expect(sortByCode(slips, (s) => s.employee.empCode).map((s) => s.employee.empCode)).toEqual(["LI20", "LI100"]);
  });
});
