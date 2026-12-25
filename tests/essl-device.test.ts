import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import { parseUsers } from "@/lib/essl/parse";
import { receiveAttlog, receiveOperlog, processDeviceLogs, queueCommand, nextCommands, ackCommands, handshake, userUpdateCommand, registerDevice } from "@/lib/essl/device";
import { makeEmployee } from "./helpers";

const line = (pin: string, ts: string) => `${pin}\t${ts}\t0\t15\t0\t0\n`;

describe("punches that arrive early are kept, not lost", () => {
  it("holds punches from a machine that is not switched on yet, then applies them when it is", async () => {
    const e = await makeEmployee({ deviceUserId: "8101" });
    const r = await receiveAttlog("HOLD-1", line("8101", "2026-10-05 09:02:00"));
    expect(r.stored).toBe(0);
    expect(await prisma.punch.count({ where: { employeeId: e.id } })).toBe(0);
    expect(await prisma.deviceLog.count({ where: { serial: "HOLD-1", processedAt: null } })).toBe(1);

    await prisma.device.update({ where: { serial: "HOLD-1" }, data: { enabled: true } });
    const p = await processDeviceLogs({ serial: "HOLD-1" });
    expect(p.stored).toBe(1);
    expect(await prisma.punch.count({ where: { employeeId: e.id } })).toBe(1);
    expect(await prisma.deviceLog.count({ where: { serial: "HOLD-1", processedAt: null } })).toBe(0);
  });

  it("holds punches for an unknown user ID until an employee gets that ID", async () => {
    await prisma.device.create({ data: { serial: "HOLD-2", enabled: true } });
    const r = await receiveAttlog("HOLD-2", line("8202", "2026-10-06 09:00:00") + line("8202", "2026-10-06 17:30:00"));
    expect(r.unmapped).toEqual(["8202"]);
    const e = await makeEmployee({});
    await prisma.employee.update({ where: { id: e.id }, data: { deviceUserId: "8202" } });
    const p = await processDeviceLogs({ pins: ["8202"] });
    expect(p.stored).toBe(2);
    const day = await prisma.attendanceDay.findUnique({ where: { employeeId_date: { employeeId: e.id, date: "2026-10-06" } } });
    expect(day?.status).toBe("P");
  });

  it("stores a line once even when the machine sends it again", async () => {
    await prisma.device.create({ data: { serial: "DUP-1", enabled: true } });
    const e = await makeEmployee({ deviceUserId: "8303" });
    await receiveAttlog("DUP-1", line("8303", "2026-10-07 09:00:00"));
    const again = await receiveAttlog("DUP-1", line("8303", "2026-10-07 09:00:00") + line("8303", "2026-10-07 18:00:00"));
    expect(again.stored).toBe(1);
    expect(await prisma.deviceLog.count({ where: { serial: "DUP-1" } })).toBe(2);
    expect(await prisma.punch.count({ where: { employeeId: e.id } })).toBe(2);
  });

  it("never turns a punch days in the future into attendance", async () => {
    await prisma.device.create({ data: { serial: "FUT-1", enabled: true } });
    const e = await makeEmployee({ deviceUserId: "8404" });
    const r = await receiveAttlog("FUT-1", line("8404", "2099-01-01 09:00:00"));
    expect(r.stored).toBe(0);
    expect(await prisma.punch.count({ where: { employeeId: e.id } })).toBe(0);
  });
});

describe("handshake and stamps", () => {
  it("remembers the last ATTLOG stamp and hands it back on the next handshake", async () => {
    await registerDevice("STAMP-1", "pushver=2.4.1");
    await receiveAttlog("STAMP-1", line("1", "2026-10-08 09:00:00"), "9999123");
    const text = await handshake("STAMP-1");
    expect(text).toContain("GET OPTION FROM: STAMP-1");
    expect(text).toContain("ATTLOGStamp=9999123");
    expect(text).toContain("Realtime=1");
    // The machine sets its clock from the server's time (always UTC) plus this zone: without it the
    // company's machine went to UTC, 5:30 behind, and eTimeTrackLite marked people absent.
    expect(text).toContain("TimeZone=5.5");
  });

  it("works out how far the machine clock is off from a real-time punch", async () => {
    await prisma.device.create({ data: { serial: "CLK-1", enabled: true } });
    const now = new Date();
    const ahead = new Date(now.getTime() + 12 * 60000);
    const p = (n: number) => String(n).padStart(2, "0");
    const ts = `${ahead.getFullYear()}-${p(ahead.getMonth() + 1)}-${p(ahead.getDate())} ${p(ahead.getHours())}:${p(ahead.getMinutes())}:${p(ahead.getSeconds())}`;
    await receiveAttlog("CLK-1", line("1", ts));
    const d = await prisma.device.findUniqueOrThrow({ where: { serial: "CLK-1" } });
    expect(d.clockOffset).toBeGreaterThanOrEqual(11);
    expect(d.clockOffset).toBeLessThanOrEqual(13);
  });
});

describe("users on the machine", () => {
  it("reads USER lines from an OPERLOG push and ignores the rest", () => {
    const body = "USER PIN=1012\tName=Harjeet Kaur\tPri=0\tPasswd=\tCard=\tGrp=1\tTZ=0000000100000000\tVerify=0\nFP PIN=1012\tFID=6\tSize=1184\tValid=1\tTMP=abc\nOPLOG 4\t0\t2026-12-05 09:00:00\t0\t0\t0\t0\nUSER PIN=7\tName=\tPri=14\n";
    expect(parseUsers(body)).toEqual([{ pin: "1012", name: "Harjeet Kaur" }, { pin: "7", name: "" }]);
  });

  it("keeps the latest name per user ID for each machine", async () => {
    await receiveOperlog("USR-1", "USER PIN=55\tName=Old Name\n");
    await receiveOperlog("USR-1", "USER PIN=55\tName=New Name\nUSER PIN=56\tName=Other\n");
    const users = await prisma.deviceUser.findMany({ where: { serial: "USR-1" }, orderBy: { pin: "asc" } });
    expect(users.map((u) => [u.pin, u.name])).toEqual([["55", "New Name"], ["56", "Other"]]);
  });

  it("builds a safe command to put an employee on the machine", () => {
    expect(userUpdateCommand("1012", "Harjeet\tKaur\nX")).toBe("DATA UPDATE USERINFO PIN=1012\tName=Harjeet Kaur X\tPri=0");
  });
});

describe("command queue", () => {
  it("hands queued commands to the machine once, then records its answer", async () => {
    const a = await queueCommand("CMD-1", "DATA QUERY ATTLOG StartTime=2026-11-01 00:00:00\tEndTime=2026-12-05 23:59:59", "Pull punches");
    const b = await queueCommand("CMD-1", "DATA QUERY USERINFO", "Fetch users");
    expect(await nextCommands("CMD-1")).toBe(`C:${a.id}:DATA QUERY ATTLOG StartTime=2026-11-01 00:00:00\tEndTime=2026-12-05 23:59:59\nC:${b.id}:DATA QUERY USERINFO\n`);
    expect(await nextCommands("CMD-1")).toBe("OK");
    await ackCommands("CMD-1", `ID=${a.id}&Return=0&CMD=DATA\nID=${b.id}&Return=-1002&CMD=DATA\n`);
    const [ca, cb] = await Promise.all([prisma.deviceCommand.findUniqueOrThrow({ where: { id: a.id } }), prisma.deviceCommand.findUniqueOrThrow({ where: { id: b.id } })]);
    expect([ca.status, cb.status]).toEqual(["DONE", "FAILED"]);
    expect(cb.result).toBe("-1002");
  });

  it("does not let one machine acknowledge another machine's command", async () => {
    const c = await queueCommand("CMD-2", "DATA QUERY USERINFO", "Fetch users");
    await nextCommands("CMD-2");
    await ackCommands("CMD-OTHER", `ID=${c.id}&Return=0&CMD=DATA`);
    expect((await prisma.deviceCommand.findUniqueOrThrow({ where: { id: c.id } })).status).toBe("SENT");
  });
});

describe("linking through an Excel import", () => {
  it("applies waiting punches when an import gives an employee that device ID", async () => {
    const { buildEmployeeWorkbook, parseEmployeeWorkbook } = await import("@/lib/excel/employees");
    const { applyEmployeeImport } = await import("@/lib/excel/applyImport");
    const { ADMIN } = await import("./helpers");
    await prisma.device.create({ data: { serial: "IMP-1", enabled: true } });
    await receiveAttlog("IMP-1", line("8505", "2026-10-09 09:00:00"));
    const e = await makeEmployee({});
    const buf = await buildEmployeeWorkbook([{ ...(await prisma.employee.findUniqueOrThrow({ where: { id: e.id } })), deviceUserId: "8505", salary: null, shiftName: null }]);
    const { rows } = await parseEmployeeWorkbook(buf);
    await applyEmployeeImport(rows, ADMIN);
    expect(await prisma.punch.count({ where: { employeeId: e.id } })).toBe(1);
  });
});

describe("removing a machine", () => {
  it("forgets the machine and, if asked, the punches it sent, rebuilding attendance", async () => {
    const { removeDevice } = await import("@/lib/essl/device");
    await prisma.device.create({ data: { serial: "GONE-1", enabled: true } });
    const e = await makeEmployee({ deviceUserId: "8606" });
    await prisma.punch.create({ data: { employeeId: e.id, timestamp: new Date("2026-10-12T17:00:00"), source: "MANUAL" } });
    await receiveAttlog("GONE-1", line("8606", "2026-10-12 09:00:00"));
    await queueCommand("GONE-1", "DATA QUERY USERINFO", "x");
    const r = await removeDevice("GONE-1", true);
    expect(r.punchesDeleted).toBe(1);
    expect(await prisma.device.findUnique({ where: { serial: "GONE-1" } })).toBeNull();
    expect(await prisma.deviceLog.count({ where: { serial: "GONE-1" } })).toBe(0);
    expect(await prisma.deviceCommand.count({ where: { serial: "GONE-1" } })).toBe(0);
    expect(await prisma.punch.count({ where: { employeeId: e.id } })).toBe(1); // the manual one stays
    const day = await prisma.attendanceDay.findUnique({ where: { employeeId_date: { employeeId: e.id, date: "2026-10-12" } } });
    expect(day?.status).toBe("MP");
  });
});
