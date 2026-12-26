import { getSessionUser } from "@/lib/session";
import { gateFeed } from "@/lib/gate";
import { getLang } from "@/i18n/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  return Response.json(await gateFeed(user, new Date(), 5, await getLang()));
}
