import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import { parseAttlog } from "@/lib/essl/parse";
import { receiveAttlog } from "@/lib/essl/device";
import { makeEmployee } from "./helpers";

describe("parseAttlog", () => {
  it("reads tab-separated ATTLOG lines and skips blanks", () => {
    const body = "10\t2026-12-02 09:10:00\t0\t15\t0\t0\n\n11\t2026-12-02 09:12:30\t0\t1\n";
    expect(parseAttlog(body)).toMatchObject([
      { deviceUserId: "10", timestamp: "2026-12-02 09:10:00" },
      { deviceUserId: "11", timestamp: "2026-12-02 09:12:30" },
    ]);
  });
  it("ignores malformed lines", () => {
    expect(parseAttlog("garbage\n10\tnot-a-date\n")).toEqual([]);
  });
});

describe("receiveAttlog", () => {
  it("ignores punches from a device the admin has not enabled, but records the device", async () => {
    const r = await receiveAttlog("NEWDEV1", "10\t2026-12-02 09:10:00\t0\t15\n");
    expect(r.stored).toBe(0);
    expect((await prisma.device.findUnique({ where: { serial: "NEWDEV1" } }))?.enabled).toBe(false);
  });

  it("stores mapped punches once, lists unmapped PINs, and builds the day", async () => {
    await prisma.device.create({ data: { serial: "DEV-OK", enabled: true } });
    const e = await makeEmployee({ deviceUserId: "7001" });
    const body = "7001\t2026-12-02 09:10:00\t0\t15\n7001\t2026-12-02 09:10:00\t0\t15\n9999\t2026-12-02 09:11:00\t0\t15\n";
    const r = await receiveAttlog("DEV-OK", body);
    expect(r).toMatchObject({ received: 3, stored: 1, unmapped: ["9999"] });
    expect(await prisma.punch.count({ where: { employeeId: e.id } })).toBe(1);
    const day = await prisma.attendanceDay.findUnique({ where: { employeeId_date: { employeeId: e.id, date: "2026-12-02" } } });
    expect(day?.status).toBe("MP");
  });
});

describe("verifyLabel", () => {
  it("names face and finger punches", async () => {
    const { verifyLabel } = await import("@/lib/essl/parse");
    expect([verifyLabel("15"), verifyLabel("1"), verifyLabel(""), verifyLabel("9")]).toEqual(["Face", "Finger", "", "Code 9"]);
  });
});
