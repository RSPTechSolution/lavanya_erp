import { prisma } from "@/lib/db";

/** Devices poll this for commands. We send none; the call just tells us the device is alive. */
export async function GET(req: Request) {
  const sn = new URL(req.url).searchParams.get("SN");
  if (sn) await prisma.device.updateMany({ where: { serial: sn }, data: { lastSeen: new Date() } });
  return new Response("OK", { headers: { "Content-Type": "text/plain" } });
}
