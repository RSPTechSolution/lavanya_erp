import { describe, it, expect } from "vitest";
import { cellTimes } from "@/lib/attendance/cellTimes";

const at = (t: string) => new Date(`2026-11-03T${t}:00`);

describe("cellTimes", () => {
  it("shows IN over OUT for a full day", () => {
    expect(cellTimes({ inTime: at("09:02"), outTime: at("17:05"), status: "P", lateMinutes: 0 })).toEqual({ inT: "09:02", outT: "17:05", late: false, missing: false, title: "IN 09:02 · OUT 17:05" });
  });

  it("flags a late IN", () => {
    expect(cellTimes({ inTime: at("09:25"), outTime: at("17:00"), status: "P", lateMinutes: 25 })).toMatchObject({ inT: "09:25", late: true, title: "IN 09:25 · OUT 17:00 · late 25m" });
  });

  it("marks a missing OUT with ! on a missed punch", () => {
    expect(cellTimes({ inTime: at("08:57"), outTime: null, status: "MP", lateMinutes: 0 })).toEqual({ inT: "08:57", outT: "!", late: false, missing: true, title: "IN 08:57 · OUT —" });
  });

  it("leaves OUT empty when the day is still running", () => {
    expect(cellTimes({ inTime: at("08:57"), outTime: null, status: "P", lateMinutes: 0 })).toEqual({ inT: "08:57", outT: "", late: false, missing: false, title: "IN 08:57 · OUT —" });
  });

  it("gives nothing for a day with no punch", () => {
    expect(cellTimes(undefined)).toBeNull();
    expect(cellTimes({ inTime: null, outTime: null, status: "A", lateMinutes: 0 })).toBeNull();
  });
});
