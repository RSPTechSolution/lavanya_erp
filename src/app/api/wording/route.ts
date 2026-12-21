import ExcelJS from "exceljs";
import { getSessionUser } from "@/lib/session";
import { MESSAGES } from "@/i18n";
import { LANG_NAMES } from "@/i18n/langs";

/** Every phrase the app shows, in all three languages, so the company can check the Hindi and Punjabi wording. Admin only. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  if (user.role !== "ADMIN") return new Response("Only an admin can download the wording", { status: 403 });
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Wording", { views: [{ state: "frozen", ySplit: 1 }] });
  const h = ws.addRow(["Key", LANG_NAMES.en, LANG_NAMES.hi, LANG_NAMES.pa]);
  h.font = { bold: true, color: { argb: "FFFFFFFF" } };
  h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1C2620" } };
  for (const key of Object.keys(MESSAGES).sort()) {
    const p = MESSAGES[key as keyof typeof MESSAGES];
    ws.addRow([key, p.en, p.hi, p.pa]);
  }
  ws.getColumn(1).width = 28;
  for (const c of [2, 3, 4]) {
    ws.getColumn(c).width = 60;
    ws.getColumn(c).alignment = { wrapText: true, vertical: "top" };
  }
  return new Response(new Uint8Array(Buffer.from(await wb.xlsx.writeBuffer())), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="wording.xlsx"' },
  });
}
