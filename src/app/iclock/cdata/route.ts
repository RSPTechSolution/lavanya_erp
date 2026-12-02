import { prisma } from "@/lib/db";
import { receiveAttlog } from "@/lib/essl/parse";

const MAX_BODY = 1_000_000; // a day of punches for a few hundred people is a few KB
const MAX_PENDING_DEVICES = 20; // unknown machines waiting for an admin; more than this is noise or abuse

const text = (body: string, status = 200) => new Response(body, { status, headers: { "Content-Type": "text/plain" } });

/** Device handshake (ADMS). Records the device and asks it to push attendance in real time. */
export async function GET(req: Request) {
  const sn = new URL(req.url).searchParams.get("SN");
  if (!sn) return text("ERROR: SN required");
  const known = await prisma.device.findUnique({ where: { serial: sn } });
  if (known) await prisma.device.update({ where: { id: known.id }, data: { lastSeen: new Date() } });
  else if ((await prisma.device.count({ where: { enabled: false } })) < MAX_PENDING_DEVICES) await prisma.device.create({ data: { serial: sn, lastSeen: new Date() } });
  else return text("ERROR: too many unapproved devices", 403);
  return text(`GET OPTION FROM: ${sn}\nATTLOGStamp=None\nOPERLOGStamp=9999\nATTPHOTOStamp=None\nErrorDelay=30\nDelay=10\nTransTimes=00:00;14:05\nTransInterval=1\nTransFlag=TransData AttLog\nTimeZone=5.5\nRealtime=1\nEncrypt=None\n`);
}

/** Device push. Only ATTLOG is stored; other tables (OPERLOG, user info, photos) are acknowledged and dropped. */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const sn = url.searchParams.get("SN");
  if (!sn) return text("ERROR: SN required");
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return text("ERROR: too large", 413);
  const body = await req.text();
  if (body.length > MAX_BODY) return text("ERROR: too large", 413);
  if (!(await prisma.device.findUnique({ where: { serial: sn } })) && (await prisma.device.count({ where: { enabled: false } })) >= MAX_PENDING_DEVICES) {
    return text("ERROR: too many unapproved devices", 403);
  }
  if ((url.searchParams.get("table") ?? "").toUpperCase() !== "ATTLOG") {
    return text(`OK: ${body.split(/\r?\n/).filter(Boolean).length}`);
  }
  const r = await receiveAttlog(sn, body);
  return text(`OK: ${r.received}`);
}
