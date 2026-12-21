import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";

/** A user's profile photo. The URL carries ?v=<photoAt>, so the browser may keep it for good. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getSessionUser())) return new Response("Sign in first", { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return new Response("Not found", { status: 404 });
  const u = await prisma.user.findUnique({ where: { id }, select: { photo: true, photoType: true } });
  if (!u?.photo || !u.photoType) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(u.photo), {
    headers: {
      "Content-Type": u.photoType,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
