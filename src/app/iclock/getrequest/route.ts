import { prisma } from "@/lib/db";
import { nextCommands } from "@/lib/essl/device";
import { logHit } from "@/lib/essl/traffic";
import { deviceReply, machineRoute } from "@/lib/essl/reply";

export const dynamic = "force-dynamic";

/** Machines poll this every few seconds. We hand over queued commands, or "OK" for nothing to do. */
async function poll(req: Request) {
  const q = new URL(req.url).searchParams;
  const sn = q.get("SN");
  if (!sn) return deviceReply("OK");
  // INFO=firmware,users,fingerprints,punches,ip,… is sent now and then; keep it for the devices page.
  const info = q.get("INFO");
  const updated = await prisma.device.updateMany({ where: { serial: sn }, data: { lastSeen: new Date(), ...(info ? { info: `INFO=${info}` } : {}) } });
  const reply = updated.count ? await nextCommands(sn) : "OK";
  if (reply !== "OK" || info) logHit(req, reply);
  return deviceReply(reply);
}

export const GET = machineRoute(poll);
