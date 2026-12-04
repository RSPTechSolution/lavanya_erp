import { prisma } from "./db";
import { employeeScope } from "./access";
import { labelPunches } from "./dashboard";
import { verifyLabel } from "./essl/parse";
import { deviceTime } from "./essl/device";
import type { SessionUser } from "./session";

export type GateItem = { id: number; name: string; dept: string; time: string; kind: "In" | "Out"; employeeId: number; via: string };
export type GateFeed = { items: GateItem[]; live: boolean; lastSync: string | null };

/** The latest punches today that this user may see, and whether a device has checked in recently. */
export async function gateFeed(user: Pick<SessionUser, "role">, now = new Date(), take = 5): Promise<GateFeed> {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [punches, devices] = await Promise.all([
    prisma.punch.findMany({
      where: { timestamp: { gte: start, lte: now }, employee: employeeScope(user) },
      select: { id: true, employeeId: true, timestamp: true, employee: { select: { name: true, department: true } } },
    }),
    prisma.device.findMany({ where: { enabled: true }, select: { lastSeen: true } }),
  ]);
  const lastSeen = devices.reduce<Date | null>((m, d) => (d.lastSeen && (!m || d.lastSeen > m) ? d.lastSeen : m), null);
  const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const latest = labelPunches(punches).slice(0, take);
  // Face or finger: the machine's verify code is on the raw line the punch came from.
  const logs = latest.length ? await prisma.deviceLog.findMany({ where: { employeeId: { in: latest.map((p) => p.employeeId) }, timestamp: { in: latest.map((p) => deviceTime(p.timestamp)) } }, select: { employeeId: true, timestamp: true, verify: true } }) : [];
  const via = new Map(logs.map((l) => [`${l.employeeId}|${l.timestamp}`, verifyLabel(l.verify)]));
  const items = latest.map((p) => ({ id: p.id, employeeId: p.employeeId, name: p.employee.name, dept: p.employee.department ?? "—", time: hhmm(p.timestamp), kind: p.kind, via: via.get(`${p.employeeId}|${deviceTime(p.timestamp)}`) ?? "" }));
  return { items, live: !!lastSeen && now.getTime() - lastSeen.getTime() < 10 * 60 * 1000, lastSync: lastSeen ? hhmm(lastSeen) : null };
}
