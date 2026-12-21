import { getSessionUser } from "@/lib/session";
import { getLang } from "@/i18n/server";
import { buildMonthSheet } from "@/lib/excel/monthSheet";

/** The month's in/out sheet to fill in, ?month=YYYY-MM. */
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  const m = new URL(req.url).searchParams.get("month") ?? "";
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(m)) return new Response("month=YYYY-MM required", { status: 400 });
  const buf = await buildMonthSheet(user, Number(m.slice(0, 4)), Number(m.slice(5, 7)), await getLang());
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="in-out-${m}.xlsx"`,
    },
  });
}
