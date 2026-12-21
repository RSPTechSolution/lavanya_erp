"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { audit } from "@/lib/audit";
import { importMonthSheet, type MonthImport } from "@/lib/excel/monthSheet";

export async function importAttendance(_: MonthImport | undefined, form: FormData): Promise<MonthImport> {
  const user = await requireUser();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { errors: [{ row: 0, message: "Choose an .xlsx file first." }] };
  const res = await importMonthSheet(Buffer.from(await file.arrayBuffer()), user);
  if (res.days) {
    await audit(user.id, user.role === "HR" ? "HrAttendanceDay" : "AttendanceDay", 0, "UPDATE", { import: { file: file.name, month: res.month, days: res.days, people: res.people } });
    revalidatePath("/attendance", "layout");
  }
  return res;
}
