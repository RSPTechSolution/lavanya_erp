import { describe, it, expect } from "vitest";
import { monthGrid, shiftMonth, isYmd, addDaysYmd } from "@/lib/ui/calendar";

describe("calendar grid", () => {
  it("gives 6 weeks starting on the Monday on or before the 1st", () => {
    const g = monthGrid(2027, 1); // 1 Jan 2027 is a Friday
    expect(g).toHaveLength(42);
    expect(g[0]).toBe("2026-12-28");
    expect(g[4]).toBe("2027-01-01");
    expect(g[41]).toBe("2027-02-07");
  });

  it("starts on the 1st itself when the month begins on a Monday", () => {
    expect(monthGrid(2027, 2)[0]).toBe("2027-02-01");
  });

  it("knows leap years", () => {
    expect(monthGrid(2028, 2)).toContain("2028-02-29");
    expect(monthGrid(2027, 2)).not.toContain("2027-02-29");
  });

  it("moves months across years", () => {
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-05", 12)).toBe("2028-05");
  });

  it("moves days across months and checks dates", () => {
    expect(addDaysYmd("2027-01-31", 1)).toBe("2027-02-01");
    expect(addDaysYmd("2027-03-01", -1)).toBe("2027-02-28");
    expect(isYmd("2027-01-02")).toBe(true);
    for (const v of ["2027-13-01", "2027-02-30", "", "02-01-2027"]) expect(isYmd(v)).toBe(false);
  });
});
