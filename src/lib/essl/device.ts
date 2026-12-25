import { prisma } from "@/lib/db";
import { rebuildDays, addDays } from "@/lib/attendance/rebuild";
import { isMonthLocked } from "@/lib/payroll/lock";
import { parseAttlog, parseUsers } from "./parse";

const MAX_PENDING_DEVICES = 20; // unknown machines waiting for an admin; more than this is noise or abuse
const FUTURE_LIMIT_MS = 24 * 60 * 60 * 1000; // a device clock a little fast is fine; days ahead is not

const toDate = (ts: string) => new Date(ts.replace(" ", "T"));

/**
 * Record that a machine called in. A new machine is added switched off; returns null when too many
 * unapproved machines are already waiting, so a flood of fake serials cannot fill the table.
 */
export async function registerDevice(serial: string, info?: string) {
  const known = await prisma.device.findUnique({ where: { serial } });
  if (known) return prisma.device.update({ where: { id: known.id }, data: { lastSeen: new Date(), ...(info ? { info } : {}) } });
  if ((await prisma.device.count({ where: { enabled: false } })) >= MAX_PENDING_DEVICES) return null;
  return prisma.device.create({ data: { serial, lastSeen: new Date(), info: info ?? "" } });
}

/**
 * The options a machine asks for when it starts: send punches the moment they happen. The machine sets
 * its clock from the reply's Date plus TimeZone; it reads 5.5 as 5 (30 minutes behind), and with no
 * TimeZone it runs on UTC. So the Date is India time already (deviceReply) and TimeZone is 0.
 */
export async function handshake(serial: string): Promise<string> {
  const d = await prisma.device.findUnique({ where: { serial } });
  return [
    `GET OPTION FROM: ${serial}`,
    `ATTLOGStamp=${d?.attlogStamp || "None"}`,
    `OPERLOGStamp=${d?.operlogStamp || "None"}`,
    "ATTPHOTOStamp=None",
    "ErrorDelay=30",
    "Delay=10",
    "TransTimes=00:00;14:05",
    "TransInterval=1",
    "TransFlag=TransData AttLog OpLog EnrollUser ChgUser",
    "TimeZone=0", // whole hours only; the India time itself comes in the reply's Date (see reply.ts)
    "Realtime=1",
    "Encrypt=None",
    "",
  ].join("\n");
}

/**
 * Store an ATTLOG push. Every line is kept in DeviceLog exactly once. Lines become punches straight away
 * when the machine is switched on and the user ID belongs to an employee; otherwise they wait.
 */
export async function receiveAttlog(serial: string, body: string, stamp?: string | null): Promise<{ received: number; stored: number; unmapped: string[] }> {
  const records = parseAttlog(body);
  const now = new Date();
  const newest = records.reduce<string | null>((m, r) => (!m || r.timestamp > m ? r.timestamp : m), null);
  // Only a small, fresh push is "real time"; a backlog says nothing about the clock.
  let clockOffset: number | undefined;
  if (newest && records.length <= 3) {
    const diff = (toDate(newest).getTime() - now.getTime()) / 60000;
    if (Math.abs(diff) <= 120) clockOffset = Math.round(diff);
  }
  const device = await prisma.device.upsert({
    where: { serial },
    create: { serial, lastSeen: now, ...(stamp ? { attlogStamp: stamp } : {}), ...(newest ? { lastPunchAt: toDate(newest) } : {}), ...(clockOffset != null ? { clockOffset } : {}) },
    update: { lastSeen: now, ...(stamp ? { attlogStamp: stamp } : {}), ...(clockOffset != null ? { clockOffset } : {}) },
  });
  if (newest && (!device.lastPunchAt || toDate(newest) > device.lastPunchAt) && toDate(newest).getTime() <= now.getTime() + FUTURE_LIMIT_MS) {
    await prisma.device.update({ where: { id: device.id }, data: { lastPunchAt: toDate(newest) } });
  }

  // Keep each line once; machines resend after restarts and on request.
  const seen = new Set<string>();
  const unique = records.filter((r) => { const k = `${r.deviceUserId}|${r.timestamp}`; if (seen.has(k)) return false; seen.add(k); return true; });
  for (let i = 0; i < unique.length; i += 500) {
    const chunk = unique.slice(i, i + 500);
    const have = await prisma.deviceLog.findMany({ where: { serial, timestamp: { in: [...new Set(chunk.map((r) => r.timestamp))] } }, select: { pin: true, timestamp: true } });
    const exists = new Set(have.map((h) => `${h.pin}|${h.timestamp}`));
    const fresh = chunk.filter((r) => !exists.has(`${r.deviceUserId}|${r.timestamp}`));
    if (fresh.length) await prisma.deviceLog.createMany({ data: fresh.map((r) => ({ serial, pin: r.deviceUserId, timestamp: r.timestamp, status: r.status, verify: r.verify })) });
  }

  const pins = [...new Set(records.map((r) => r.deviceUserId))];
  const mapped = new Set((await prisma.employee.findMany({ where: { deviceUserId: { in: pins } }, select: { deviceUserId: true } })).map((e) => e.deviceUserId!));
  const unmapped = pins.filter((p) => !mapped.has(p));
  const stored = device.enabled && pins.length ? (await processDeviceLogs({ serial })).stored : 0;
  return { received: records.length, stored, unmapped };
}

/** Store the user list a machine sends (OPERLOG / USERINFO). Other OPERLOG lines are acknowledged and dropped. */
export async function receiveOperlog(serial: string, body: string, stamp?: string | null): Promise<number> {
  await prisma.device.upsert({ where: { serial }, create: { serial, lastSeen: new Date(), ...(stamp ? { operlogStamp: stamp } : {}) }, update: { lastSeen: new Date(), ...(stamp ? { operlogStamp: stamp } : {}) } });
  const users = parseUsers(body);
  for (const u of users) {
    await prisma.deviceUser.upsert({ where: { serial_pin: { serial, pin: u.pin } }, create: { serial, pin: u.pin, name: u.name }, update: { name: u.name } });
  }
  return body.split(/\r?\n/).filter(Boolean).length;
}

// One processing run at a time, so a machine resending a backlog cannot create the same punch twice.
let running: Promise<unknown> = Promise.resolve();

/**
 * Turn waiting DeviceLog lines into punches: only from machines that are switched on, only for user IDs
 * that belong to an employee. Rebuilds the attendance days touched. Safe to call any time.
 */
export function processDeviceLogs(filter: { serial?: string; pins?: string[] } = {}): Promise<{ stored: number; waiting: number }> {
  const job = running.then(() => processNow(filter));
  running = job.catch(() => undefined);
  return job;
}

async function processNow(filter: { serial?: string; pins?: string[] }) {
  const enabled = (await prisma.device.findMany({ where: { enabled: true, ...(filter.serial ? { serial: filter.serial } : {}) }, select: { serial: true } })).map((d) => d.serial);
  const where = { processedAt: null, serial: { in: enabled }, ...(filter.pins ? { pin: { in: filter.pins } } : {}) };
  const latest = Date.now() + FUTURE_LIMIT_MS;
  const touched = new Map<number, Set<string>>();
  let stored = 0;
  let cursor = 0;
  if (enabled.length) {
    for (;;) {
      const logs = await prisma.deviceLog.findMany({ where: { ...where, id: { gt: cursor } }, orderBy: { id: "asc" }, take: 2000 });
      if (!logs.length) break;
      cursor = logs[logs.length - 1].id;
      const employees = await prisma.employee.findMany({ where: { deviceUserId: { in: [...new Set(logs.map((l) => l.pin))] } }, select: { id: true, deviceUserId: true } });
      const byPin = new Map(employees.map((e) => [e.deviceUserId!, e.id]));
      const perEmp = new Map<number, typeof logs>();
      for (const l of logs) {
        const id = byPin.get(l.pin);
        const t = toDate(l.timestamp).getTime();
        if (!id || isNaN(t) || t > latest) continue; // waits: unknown user, or a clock days ahead
        if (!perEmp.has(id)) perEmp.set(id, []);
        perEmp.get(id)!.push(l);
      }
      for (const [employeeId, mine] of perEmp) {
        const stamps = [...new Set(mine.map((l) => l.timestamp))];
        const have = new Set((await prisma.punch.findMany({ where: { employeeId, timestamp: { in: stamps.map(toDate) } }, select: { timestamp: true } })).map((p) => p.timestamp.getTime()));
        const fresh = stamps.filter((s) => !have.has(toDate(s).getTime()));
        const serialOf = new Map(mine.map((l) => [l.timestamp, l.serial]));
        if (fresh.length) await prisma.punch.createMany({ data: fresh.map((s) => ({ employeeId, timestamp: toDate(s), source: "DEVICE" as const, deviceSerial: serialOf.get(s) })) });
        stored += fresh.length;
        await prisma.deviceLog.updateMany({ where: { id: { in: mine.map((l) => l.id) } }, data: { processedAt: new Date(), employeeId } });
        if (!touched.has(employeeId)) touched.set(employeeId, new Set());
        fresh.forEach((s) => touched.get(employeeId)!.add(s.slice(0, 10)));
      }
    }
  }
  for (const [employeeId, dates] of touched) {
    // Rebuild runs of consecutive dates; each run starts a day early because an
    // after-midnight punch may close the previous night shift.
    const sorted = [...dates].sort();
    let start = sorted[0], prev = sorted[0];
    for (const d of [...sorted.slice(1), null]) {
      if (d && addDays(prev, 1) >= d) { prev = d; continue; }
      await rebuildDays(employeeId, addDays(start, -1), prev);
      if (d) start = prev = d;
    }
  }
  const waiting = await prisma.deviceLog.count({ where: { processedAt: null, ...(filter.serial ? { serial: filter.serial } : {}), ...(filter.pins ? { pin: { in: filter.pins } } : {}) } });
  return { stored, waiting };
}

/** Queue a command; the machine collects it on its next poll (every 10 seconds or so). */
export function queueCommand(serial: string, command: string, label: string) {
  return prisma.deviceCommand.create({ data: { serial, command, label } });
}

/** What a polling machine should do now: "C:<id>:<command>" lines, or "OK" for nothing. */
export async function nextCommands(serial: string): Promise<string> {
  const cmds = await prisma.deviceCommand.findMany({ where: { serial, status: "QUEUED" }, orderBy: { id: "asc" }, take: 10 });
  if (!cmds.length) return "OK";
  await prisma.deviceCommand.updateMany({ where: { id: { in: cmds.map((c) => c.id) } }, data: { status: "SENT", sentAt: new Date() } });
  return cmds.map((c) => `C:${c.id}:${c.command}\n`).join("");
}

/** The machine's answers: "ID=<id>&Return=<code>&CMD=<name>" per line. Return 0 or more means it worked. */
export async function ackCommands(serial: string, body: string): Promise<void> {
  for (const line of body.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const q = new URLSearchParams(line.trim());
    const id = Number(q.get("ID"));
    const ret = q.get("Return") ?? "";
    if (!id) continue;
    await prisma.deviceCommand.updateMany({
      where: { id, serial, status: { in: ["SENT", "QUEUED"] } },
      data: { status: Number(ret) >= 0 ? "DONE" : "FAILED", result: ret, doneAt: new Date() },
    });
  }
}

/** Command that creates or renames a user on the machine. Faces are still enrolled on the machine itself. */
export function userUpdateCommand(pin: string, name: string): string {
  const clean = (s: string) => s.replace(/[\t\r\n]+/g, " ").trim();
  return `DATA UPDATE USERINFO PIN=${clean(pin)}\tName=${clean(name)}\tPri=0`;
}

/** "YYYY-MM-DD HH:MM:SS" in this PC's local time. */
export function deviceTime(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/**
 * User IDs a machine has sent that belong to no employee, newest first, with the name the machine
 * reports (if it sent its user list) and how many punches are waiting for them. At most `limit`.
 */
export async function unknownUsers(serial: string, limit = 50): Promise<{ pin: string; name: string; waiting: number; last: string }[]> {
  const known = new Set((await prisma.employee.findMany({ where: { deviceUserId: { not: null } }, select: { deviceUserId: true } })).map((e) => e.deviceUserId!));
  const groups = await prisma.deviceLog.groupBy({ by: ["pin"], where: { serial, processedAt: null }, _count: true, _max: { timestamp: true }, orderBy: { _max: { timestamp: "desc" } } });
  const users = await prisma.deviceUser.findMany({ where: { serial } });
  const names = new Map(users.map((u) => [u.pin, u.name]));
  const fromLogs = groups.filter((g) => !known.has(g.pin)).map((g) => ({ pin: g.pin, name: names.get(g.pin) ?? "", waiting: g._count, last: g._max.timestamp ?? "" }));
  // Users enrolled on the machine who have not punched yet are worth linking too.
  const seen = new Set(fromLogs.map((u) => u.pin));
  const idle = users.filter((u) => !known.has(u.pin) && !seen.has(u.pin)).map((u) => ({ pin: u.pin, name: u.name, waiting: 0, last: "" }));
  return [...fromLogs, ...idle].slice(0, limit);
}

/**
 * Forget a machine: its waiting lines, user list and commands. With `withPunches`, also delete the punches
 * it sent (outside locked months) and rebuild those days. For removing a test machine or a returned one.
 */
export async function removeDevice(serial: string, withPunches: boolean): Promise<{ punchesDeleted: number }> {
  let punchesDeleted = 0;
  if (withPunches) {
    const punches = await prisma.punch.findMany({ where: { deviceSerial: serial }, select: { id: true, employeeId: true, timestamp: true } });
    const lock = new Map<string, boolean>();
    const doomed: typeof punches = [];
    for (const p of punches) {
      const ym = `${p.timestamp.getFullYear()}-${p.timestamp.getMonth() + 1}`;
      if (!lock.has(ym)) lock.set(ym, await isMonthLocked(p.timestamp.getFullYear(), p.timestamp.getMonth() + 1));
      if (!lock.get(ym)) doomed.push(p);
    }
    await prisma.punch.deleteMany({ where: { id: { in: doomed.map((p) => p.id) } } });
    punchesDeleted = doomed.length;
    const byEmp = new Map<number, string[]>();
    for (const p of doomed) {
      const d = deviceTime(p.timestamp).slice(0, 10);
      byEmp.set(p.employeeId, [...(byEmp.get(p.employeeId) ?? []), d]);
    }
    for (const [employeeId, dates] of byEmp) {
      const sorted = [...new Set(dates)].sort();
      for (const d of sorted) await rebuildDays(employeeId, addDays(d, -1), d);
    }
  }
  await prisma.$transaction([
    prisma.deviceLog.deleteMany({ where: { serial } }),
    prisma.deviceUser.deleteMany({ where: { serial } }),
    prisma.deviceCommand.deleteMany({ where: { serial } }),
    prisma.device.deleteMany({ where: { serial } }),
  ]);
  return { punchesDeleted };
}
