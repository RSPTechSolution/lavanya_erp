import { handshake, registerDevice } from "@/lib/essl/device";
import { logHit } from "@/lib/essl/traffic";
import { deviceReply, machineRoute } from "@/lib/essl/reply";

export const dynamic = "force-dynamic";

/** Newer firmware asks for its options here instead of on GET /iclock/cdata. Same answer. */
async function options(req: Request) {
  const sn = new URL(req.url).searchParams.get("SN");
  if (req.method === "POST") await req.text();
  if (!sn || !(await registerDevice(sn))) return deviceReply("ERROR", { status: 403 });
  const reply = await handshake(sn);
  logHit(req, reply);
  return deviceReply(reply);
}
const reply = machineRoute(options);
export { reply as GET, reply as POST };
