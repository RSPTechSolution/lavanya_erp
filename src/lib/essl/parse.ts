import { prisma } from "@/lib/db";
import { rebuildDays } from "@/lib/attendance/rebuild";

const MAX_UNMAPPED = 50;

export type AttlogRecord = { deviceUserId: string; timestamp: string };

/** ATTLOG body from an eSSL/ZKTeco device in ADMS push mode: "PIN<TAB>YYYY-MM-DD HH:MM:SS<TAB>status<TAB>verify…" per line. */
export function parseAttlog(body: string): AttlogRecord[] {
  const out: AttlogRecord[] = [];
  for (const line of body.split(/\r?\n/)) {
    const [pin, ts] = line.split("\t");
    if (!pin || !ts || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(ts.trim())) continue;
    out.push({ deviceUserId: pin.trim(), timestamp: ts.trim() });
  }
  return out;
}

/** Store punches from one device push. Unknown devices are registered but ignored until an admin enables them. */
export async function receiveAttlog(serial: string, body: string): Promise<{ received: number; stored: number; unmapped: string[] }> {
  const device = await prisma.device.upsert({ where: { serial }, create: { serial, lastSeen: new Date() }, update: { lastSeen: new Date() } });
  const records = parseAttlog(body);
  if (!device.enabled) return { received: records.length, stored: 0, unmapped: [] };
  const pins = [...new Set(records.map((r) => r.deviceUserId))];
  const employees = await prisma.employee.findMany({ where: { deviceUserId: { in: pins } }, select: { id: true, deviceUserId: true } });
  const byPin = new Map(employees.map((e) => [e.deviceUserId!, e.id]));
  const unmapped = pins.filter((p) => !byPin.has(p));
  const touched = new Map<number, Set<string>>();
  let stored = 0;
  const latest = Date.now() + 24 * 60 * 60 * 1000; // a device clock a little fast is fine; days ahead is not
  for (const r of records) {
    const employeeId = byPin.get(r.deviceUserId);
    if (!employeeId) continue;
    const timestamp = new Date(r.timestamp.replace(" ", "T"));
    if (isNaN(timestamp.getTime()) || timestamp.getTime() > latest) continue;
    const exists = await prisma.punch.findUnique({ where: { employeeId_timestamp: { employeeId, timestamp } } });
    if (exists) continue;
    await prisma.punch.create({ data: { employeeId, timestamp, source: "DEVICE", deviceSerial: serial } });
    stored++;
    if (!touched.has(employeeId)) touched.set(employeeId, new Set());
    touched.get(employeeId)!.add(r.timestamp.slice(0, 10));
  }
  for (const [employeeId, dates] of touched) {
    const sorted = [...dates].sort();
    // a punch after midnight may close yesterday's night shift, so rebuild from the day before
    const from = new Date(`${sorted[0]}T00:00:00`);
    from.setDate(from.getDate() - 1);
    const f = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, "0")}-${String(from.getDate()).padStart(2, "0")}`;
    await rebuildDays(employeeId, f, sorted[sorted.length - 1]);
  }
  if (unmapped.length) {
    const prev = new Set(device.unmappedPins.split(",").filter(Boolean));
    unmapped.forEach((p) => prev.add(p));
    await prisma.device.update({ where: { id: device.id }, data: { unmappedPins: [...prev].slice(0, MAX_UNMAPPED).join(",") } });
  }
  return { received: records.length, stored, unmapped };
}
