import { registerDevice } from "@/lib/essl/device";
import { logHit } from "@/lib/essl/traffic";

export const dynamic = "force-dynamic";

/** Newer firmware registers before its first handshake and expects a registry code back. */
export async function POST(req: Request) {
  const sn = new URL(req.url).searchParams.get("SN");
  await req.text();
  if (!sn || !(await registerDevice(sn))) return new Response("ERROR", { status: 403 });
  const reply = `RegistryCode=${sn}`;
  logHit(req, reply);
  return new Response(reply, { headers: { "Content-Type": "text/plain" } });
}
