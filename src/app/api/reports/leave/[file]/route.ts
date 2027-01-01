import { getSessionUser } from "@/lib/session";
import { getLang } from "@/i18n/server";
import { gridToPdf, gridToXlsx } from "@/lib/reports/grid";
import { leaveRegisterGrid, loadLeaveRegister } from "@/lib/leave/register";

/** The Leave Register: register.xlsx|pdf with ?year=YYYY and, for one month, &month=MM. Admin or HR side by who asks. */
export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const user = await getSessionUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  const kind = /^register\.(xlsx|pdf)$/.exec((await params).file);
  if (!kind) return new Response("Unknown file", { status: 404 });
  const q = new URL(req.url).searchParams;
  const y = q.get("year") ?? "", m = q.get("month") ?? "";
  if (!/^\d{4}$/.test(y) || (m && !/^(0?[1-9]|1[0-2])$/.test(m))) return new Response("year=YYYY (and month=MM) required", { status: 400 });
  const year = Number(y), month = m ? Number(m) : null;
  const lang = await getLang();
  const data = await loadLeaveRegister(user, year, month, lang);
  const grid = leaveRegisterGrid({ ...data, lang, year, month });
  const pdf = kind[1] === "pdf";
  const name = `leave-register-${year}${month ? `-${String(month).padStart(2, "0")}` : ""}.${kind[1]}`;
  return new Response(new Uint8Array(pdf ? await gridToPdf(grid) : await gridToXlsx(grid)), {
    headers: {
      "Content-Type": pdf ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
    },
  });
}
