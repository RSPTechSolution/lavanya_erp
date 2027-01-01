import { ackCommands } from "@/lib/essl/device";
import { logHit } from "@/lib/essl/traffic";
import { deviceReply, machineRoute } from "@/lib/essl/reply";

export const dynamic = "force-dynamic";

/** After running a command the machine reports back: "ID=<id>&Return=<code>&CMD=<name>" per line. */
async function commandResult(req: Request) {
  const sn = new URL(req.url).searchParams.get("SN");
  const body = await req.text();
  if (sn) await ackCommands(sn, body);
  logHit(req, `OK · ${body.trim().split(/\r?\n/)[0] ?? ""}`, body.split(/\r?\n/).filter(Boolean).length);
  return deviceReply("OK");
}

export const POST = machineRoute(commandResult);
