import { getSessionUser } from "@/lib/session";
import { getLang } from "@/i18n/server";
import { buildMonthSheet, buildSampleSheet } from "@/lib/excel/monthSheet";

/** The month's in/out sheet to fill in, ?month=YYYY-MM; with &sample=1, the same sheet with made-up workers. */
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  const q = new URL(req.url).searchParams;
  const m = q.get("month") ?? "";
  const sample = q.get("sample") === "1";
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(m)) return new Response("month=YYYY-MM required", { status: 400 });
  const year = Number(m.slice(0, 4)), month = Number(m.slice(5, 7)), lang = await getLang();
  const buf = sample ? await buildSampleSheet(year, month, lang) : await buildMonthSheet(user, year, month, lang);
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="in-out-${sample ? "sample" : m}.xlsx"`,
    },
  });
}
