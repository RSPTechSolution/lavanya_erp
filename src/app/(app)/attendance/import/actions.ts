"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireUser } from "@/lib/session";
import { audit } from "@/lib/audit";
import { importMonthSheet, type MonthImport } from "@/lib/excel/monthSheet";
import { importHrMusterPdf, type PdfImportResult } from "@/lib/hr/importPdfAttendance";

export async function importHrPdfAttendance(_: PdfImportResult | undefined, form: FormData): Promise<PdfImportResult> {
  const user = await requireAdmin();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { errors: [{ row: 0, message: "Choose a .pdf file first." }] };
  const res = await importHrMusterPdf(Buffer.from(await file.arrayBuffer()), user);
  if (!res.errors && res.month) {
    await audit(user.id, "HrAttendanceDay", 0, "UPDATE", {
      pdfImport: { file: file.name, month: res.month, days: res.days, people: res.people, skipped: res.skipped?.length ?? 0 },
    });
    revalidatePath("/attendance", "layout");
    revalidatePath("/");
  }
  return res;
}

/** The month's in/out sheet, saved on the importer's own side: Admin tables for the admin, HR tables for HR. */
export async function importAttendance(_: MonthImport | undefined, form: FormData): Promise<MonthImport> {
  const user = await requireUser();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { errors: [{ row: 0, message: "Choose an .xlsx file first." }] };
  const res = await importMonthSheet(Buffer.from(await file.arrayBuffer()), user);
  if (res.days) {
    await audit(user.id, "AttendanceDay", 0, "UPDATE", { import: { file: file.name, month: res.month, days: res.days, people: res.people } });
    revalidatePath("/attendance", "layout");
  }
  return res;
}
