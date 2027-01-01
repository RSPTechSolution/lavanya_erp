import { prisma } from "@/lib/db";
import { deviceReply, machineRoute } from "@/lib/essl/reply";

export const dynamic = "force-dynamic";

/** Keep-alive some firmware sends while uploading a large backlog. */
async function keepAlive(req: Request) {
  const sn = new URL(req.url).searchParams.get("SN");
  if (sn) await prisma.device.updateMany({ where: { serial: sn }, data: { lastSeen: new Date() } });
  return deviceReply("OK");
}

export const GET = machineRoute(keepAlive);
