import { describe, it, expect } from "vitest";
import { deriveDay, type ShiftRule } from "@/lib/attendance/derive";

const shift: ShiftRule = { start: "09:00", end: "17:00", fullDayHours: 8, halfDayHours: 4, graceMinutes: 15, otAllowed: true, otAfterHours: 8 };
const D = "2026-12-02";
const t = (hhmm: string, date = D) => new Date(`${date}T${hhmm}:00`);

describe("deriveDay", () => {
  it("full day with overtime", () => {
    const r = deriveDay([t("09:10"), t("17:30")], shift, D, false, false);
    expect(r).toMatchObject({ status: "P", workedMinutes: 500, otMinutes: 20, lateMinutes: 0 });
  });
  it("late beyond grace counts from shift start", () => {
    const r = deriveDay([t("09:30"), t("17:00")], shift, D, false, false);
    expect(r).toMatchObject({ status: "P", lateMinutes: 30 });
  });
  it("half day", () => {
    expect(deriveDay([t("09:00"), t("13:30")], shift, D, false, false)).toMatchObject({ status: "HD", workedMinutes: 270 });
  });
  it("too short is absent", () => {
    expect(deriveDay([t("09:00"), t("11:00")], shift, D, false, false).status).toBe("A");
  });
  it("single punch is a missed punch with no hours", () => {
    expect(deriveDay([t("09:05")], shift, D, false, false)).toMatchObject({ status: "MP", workedMinutes: 0, inTime: t("09:05"), outTime: null });
  });
  it("no punches: holiday, weekly off, absent", () => {
    expect(deriveDay([], shift, D, true, false).status).toBe("H");
    expect(deriveDay([], shift, D, false, true).status).toBe("WO");
    expect(deriveDay([], shift, D, false, false).status).toBe("A");
  });
  it("uses first in and last out across several punches", () => {
    expect(deriveDay([t("13:00"), t("09:00"), t("17:00"), t("12:00")], shift, D, false, false)).toMatchObject({ workedMinutes: 480, inTime: t("09:00"), outTime: t("17:00") });
  });
  it("night shift across midnight", () => {
    const night: ShiftRule = { ...shift, start: "21:00", end: "05:00" };
    expect(deriveDay([t("21:00"), t("05:00", "2026-12-03")], night, D, false, false)).toMatchObject({ workedMinutes: 480, status: "P" });
  });
  it("no overtime when the shift does not allow it", () => {
    expect(deriveDay([t("09:00"), t("18:30")], { ...shift, otAllowed: false }, D, false, false).otMinutes).toBe(0);
  });
  it("ignores duplicate punches a few seconds apart", () => {
    expect(deriveDay([t("09:00"), new Date(`${D}T09:00:20`)], shift, D, false, false).status).toBe("MP");
  });
});

describe("punchesForDay: times typed by hand win over the machine for that day", () => {
  const t = (hm: string) => new Date(`2026-11-03T${hm}:00`);
  it("uses only the typed punches when both times were typed", async () => {
    const { punchesForDay } = await import("@/lib/attendance/derive");
    const got = punchesForDay([
      { timestamp: t("08:48"), source: "DEVICE" },
      { timestamp: t("17:09"), source: "DEVICE" },
      { timestamp: t("09:00"), source: "MANUAL" },
      { timestamp: t("18:00"), source: "MANUAL" },
    ]);
    expect(got.map((d) => d.getHours() * 60 + d.getMinutes())).toEqual([540, 1080]);
  });
  it("adds a single typed punch to the machine's, to fill a missed out-punch", async () => {
    const { punchesForDay } = await import("@/lib/attendance/derive");
    expect(punchesForDay([{ timestamp: t("08:48"), source: "DEVICE" }, { timestamp: t("17:30"), source: "MANUAL" }])).toHaveLength(2);
  });
  it("uses the machine punches when nothing was typed", async () => {
    const { punchesForDay } = await import("@/lib/attendance/derive");
    expect(punchesForDay([{ timestamp: t("08:48"), source: "DEVICE" }, { timestamp: t("17:09"), source: "DEVICE" }])).toHaveLength(2);
  });
});

describe("deriveDay with a break", () => {
  const withBreak: ShiftRule = { ...shift, breakMinutes: 30 };
  it("takes the break out of a full day", () => {
    expect(deriveDay([t("09:00"), t("17:00")], withBreak, D, false, false)).toMatchObject({ workedMinutes: 450, status: "P", otMinutes: 0 });
  });
  it("counts overtime after the break is taken out", () => {
    expect(deriveDay([t("09:00"), t("19:00")], withBreak, D, false, false).otMinutes).toBe(90);
  });
  it("takes nothing from a stay of 5 hours or less", () => {
    expect(deriveDay([t("09:00"), t("13:30")], withBreak, D, false, false)).toMatchObject({ workedMinutes: 270, status: "HD" });
    expect(deriveDay([t("09:00"), t("14:00")], withBreak, D, false, false).workedMinutes).toBe(300);
  });
  it("takes only the time past 5 hours when that is less than the break", () => {
    expect(deriveDay([t("09:00"), t("14:10")], withBreak, D, false, false).workedMinutes).toBe(300);
    expect(deriveDay([t("09:00"), t("14:40")], withBreak, D, false, false).workedMinutes).toBe(310);
  });
  it("night shift loses the break too", () => {
    const night = { ...withBreak, start: "21:00", end: "05:00" };
    expect(deriveDay([t("21:00"), t("05:00", "2026-12-03")], night, D, false, false).workedMinutes).toBe(450);
  });
});
