import { handshake, registerDevice } from "@/lib/essl/device";
import { logHit } from "@/lib/essl/traffic";

export const dynamic = "force-dynamic";

/** Newer firmware asks for its options here instead of on GET /iclock/cdata. Same answer. */
async function options(req: Request) {
  const sn = new URL(req.url).searchParams.get("SN");
  if (req.method === "POST") await req.text();
  if (!sn || !(await registerDevice(sn))) return new Response("ERROR", { status: 403 });
  const reply = await handshake(sn);
  logHit(req, reply);
  return new Response(reply, { headers: { "Content-Type": "text/plain" } });
}
export { options as GET, options as POST };
