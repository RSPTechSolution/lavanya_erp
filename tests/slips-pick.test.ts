import { describe, it, expect } from "vitest";
import { pickSlips } from "@/lib/payroll/pick";

describe("pickSlips", () => {
  const rows = [{ employeeId: 1 }, { employeeId: 2 }, { employeeId: 3 }];
  it("keeps every slip when no ids are asked for", () => {
    expect(pickSlips(rows, null)).toEqual(rows);
    expect(pickSlips(rows, "")).toEqual(rows);
  });
  it("keeps only the asked ids and ignores junk", () => {
    expect(pickSlips(rows, "2,x,3")).toEqual([{ employeeId: 2 }, { employeeId: 3 }]);
  });
});
