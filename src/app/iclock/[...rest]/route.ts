import { logHit } from "@/lib/essl/traffic";

export const dynamic = "force-dynamic";

/** Any other /iclock call some firmware makes: say OK so the machine carries on, and note it on the devices page. */
async function other(req: Request) {
  if (req.method === "POST") await req.text().catch(() => "");
  logHit(req, "OK (not used)");
  return new Response("OK", { headers: { "Content-Type": "text/plain" } });
}
export { other as GET, other as POST };
