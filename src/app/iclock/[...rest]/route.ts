import { logHit } from "@/lib/essl/traffic";
import { deviceReply, machineRoute } from "@/lib/essl/reply";

export const dynamic = "force-dynamic";

/** Any other /iclock call some firmware makes: say OK so the machine carries on, and note it on the devices page. */
async function other(req: Request) {
  if (req.method === "POST") await req.text().catch(() => "");
  logHit(req, "OK (not used)");
  return deviceReply("OK");
}
const reply = machineRoute(other);
export { reply as GET, reply as POST };
