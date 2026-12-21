import { ackCommands } from "@/lib/essl/device";
import { logHit } from "@/lib/essl/traffic";

export const dynamic = "force-dynamic";

/** After running a command the machine reports back: "ID=<id>&Return=<code>&CMD=<name>" per line. */
export async function POST(req: Request) {
  const sn = new URL(req.url).searchParams.get("SN");
  const body = await req.text();
  if (sn) await ackCommands(sn, body);
  logHit(req, `OK · ${body.trim().split(/\r?\n/)[0] ?? ""}`, body.split(/\r?\n/).filter(Boolean).length);
  return new Response("OK", { headers: { "Content-Type": "text/plain" } });
}
