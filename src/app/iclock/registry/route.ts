import { registerDevice } from "@/lib/essl/device";
import { logHit } from "@/lib/essl/traffic";
import { deviceReply, machineRoute } from "@/lib/essl/reply";

export const dynamic = "force-dynamic";

/** Newer firmware registers before its first handshake and expects a registry code back. */
async function register(req: Request) {
  const sn = new URL(req.url).searchParams.get("SN");
  await req.text();
  if (!sn || !(await registerDevice(sn))) return deviceReply("ERROR", { status: 403 });
  const reply = `RegistryCode=${sn}`;
  logHit(req, reply);
  return deviceReply(reply);
}

export const POST = machineRoute(register);
