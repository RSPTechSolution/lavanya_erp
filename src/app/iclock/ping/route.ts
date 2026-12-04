import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Keep-alive some firmware sends while uploading a large backlog. */
export async function GET(req: Request) {
  const sn = new URL(req.url).searchParams.get("SN");
  if (sn) await prisma.device.updateMany({ where: { serial: sn }, data: { lastSeen: new Date() } });
  return new Response("OK", { headers: { "Content-Type": "text/plain" } });
}
