import { describe, it, expect } from "vitest";
import { addDays } from "@/lib/attendance/dates";

describe("addDays", () => {
  it("steps across month and year ends", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-01", -1)).toBe("2026-11-30");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("typedPunchTimes", () => {
  const night = { start: "21:00", end: "05:00" };
  const day = { start: "09:00", end: "17:00" };
  const show = (d: Date | null) => (d ? `${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : null);
  it("puts a night shift's out on the next morning when it is before the in", async () => {
    const { typedPunchTimes } = await import("@/lib/attendance/dates");
    const r = typedPunchTimes("2026-11-30", "20:47", "05:03", night);
    expect([show(r.in), show(r.out)]).toEqual(["30 20:47", "1 05:03"]);
  });
  it("keeps day-time hours typed for a night-shift person on the same day", async () => {
    const { typedPunchTimes } = await import("@/lib/attendance/dates");
    const r = typedPunchTimes("2026-11-30", "08:30", "17:59", night);
    expect([show(r.in), show(r.out)]).toEqual(["30 08:30", "30 17:59"]);
  });
  it("treats an out alone on a night shift as next morning, and a day shift as the same day", async () => {
    const { typedPunchTimes } = await import("@/lib/attendance/dates");
    expect(show(typedPunchTimes("2026-11-30", "", "05:10", night).out)).toBe("1 05:10");
    expect(show(typedPunchTimes("2026-11-30", "", "17:10", day).out)).toBe("30 17:10");
    expect(typedPunchTimes("2026-11-30", "", "", day)).toEqual({ in: null, out: null });
  });
});
