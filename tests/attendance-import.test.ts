import { describe, it, expect } from "vitest";
import { parseSheetDate, parseSheetTime } from "@/lib/excel/attendance";

describe("parseSheetDate", () => {
  it("reads an Excel date cell", () => expect(parseSheetDate(new Date(Date.UTC(2026, 11, 5)))).toBe("2026-12-05"));
  it.each(["2026-12-05", "05-12-2026", "05/12/2026"])("reads %s day first", (v) => expect(parseSheetDate(v)).toBe("2026-12-05"));
  it("refuses a day that does not exist", () => expect(parseSheetDate("31-02-2026")).toBeNull());
  it("refuses month-first dates", () => expect(parseSheetDate("12/31/2026")).toBeNull());
});

describe("parseSheetTime", () => {
  it("reads an Excel time cell", () => expect(parseSheetTime(new Date(Date.UTC(1899, 11, 30, 9, 5)))).toBe("09:05"));
  it.each([
    ["9:00", "09:00"],
    ["9:00 PM", "21:00"],
    ["12:15 AM", "00:15"],
    ["09:00:00", "09:00"],
    [9, "09:00"],
    [0.75, "18:00"],
    ["", ""],
  ] as const)("reads %s as %s", (v, want) => expect(parseSheetTime(v)).toBe(want));
  it("treats an empty cell as blank", () => expect(parseSheetTime(null)).toBe(""));
  it.each(["25:00", "abc"])("refuses %s", (v) => expect(parseSheetTime(v)).toBeNull());
});
