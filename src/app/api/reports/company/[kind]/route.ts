import { getSessionUser } from "@/lib/session";
import { getSettingsMap } from "@/lib/settings";
import { loadPeople } from "@/lib/reports/companyData";
import { musterGrid, performanceGrid } from "@/lib/reports/companySheets";
import { gridToPdf, gridToXlsx } from "@/lib/reports/grid";
import { getLang } from "@/i18n/server";

/** The company's attendance sheets: performance.xlsx|pdf and muster.xlsx|pdf, with ?month=YYYY-MM. */
export async function GET(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const user = await getSessionUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  const kind = /^(performance|muster)\.(xlsx|pdf)$/.exec((await params).kind);
  if (!kind) return new Response("Unknown file", { status: 404 });
  const m = new URL(req.url).searchParams.get("month") ?? "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) return new Response("month=YYYY-MM required", { status: 400 });
  const year = Number(m.slice(0, 4)), month = Number(m.slice(5, 7));
  const [settings, people] = await Promise.all([getSettingsMap(), loadPeople(user, year, month, undefined, await getLang())]);
  const grid = (kind[1] === "muster" ? musterGrid : performanceGrid)({ company: settings["company.name"], year, month, people: [...people.values()] });
  const pdf = kind[2] === "pdf";
  return new Response(new Uint8Array(pdf ? await gridToPdf(grid) : await gridToXlsx(grid)), {
    headers: {
      "Content-Type": pdf ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${kind[1] === "muster" ? "muster-roll" : "monthly-performance"}-${m}.${kind[2]}"`,
    },
  });
}
