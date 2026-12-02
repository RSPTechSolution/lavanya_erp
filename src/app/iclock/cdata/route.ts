import { prisma } from "@/lib/db";
import { receiveAttlog } from "@/lib/essl/parse";

const text = (body: string) => new Response(body, { headers: { "Content-Type": "text/plain" } });

/** Device handshake (ADMS). Records the device and asks it to push attendance in real time. */
export async function GET(req: Request) {
  const sn = new URL(req.url).searchParams.get("SN");
  if (!sn) return text("ERROR: SN required");
  await prisma.device.upsert({ where: { serial: sn }, create: { serial: sn, lastSeen: new Date() }, update: { lastSeen: new Date() } });
  return text(`GET OPTION FROM: ${sn}\nATTLOGStamp=None\nOPERLOGStamp=9999\nATTPHOTOStamp=None\nErrorDelay=30\nDelay=10\nTransTimes=00:00;14:05\nTransInterval=1\nTransFlag=TransData AttLog\nTimeZone=5.5\nRealtime=1\nEncrypt=None\n`);
}

/** Device push. Only ATTLOG is stored; other tables (OPERLOG, user info, photos) are acknowledged and dropped. */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const sn = url.searchParams.get("SN");
  if (!sn) return text("ERROR: SN required");
  const body = await req.text();
  if ((url.searchParams.get("table") ?? "").toUpperCase() !== "ATTLOG") {
    return text(`OK: ${body.split(/\r?\n/).filter(Boolean).length}`);
  }
  const r = await receiveAttlog(sn, body);
  return text(`OK: ${r.received}`);
}
