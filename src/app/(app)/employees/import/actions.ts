"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { audit } from "@/lib/audit";
import { importWorkbook, type ImportState } from "@/lib/excel/importFile";

export async function importEmployees(_: ImportState, form: FormData): Promise<ImportState> {
  const user = await requireUser();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { errors: [{ row: 0, message: "Choose an .xlsx file first." }] };
  const res = await importWorkbook(Buffer.from(await file.arrayBuffer()), user);
  // Audit whenever something was written: employees can be saved even when the attendance lines are then refused.
  if (res.ok || res.employeesSaved) {
    await audit(user.id, user.role === "HR" ? "HrEmployee" : "Employee", 0, "UPDATE", { import: { file: file.name, employees: res.employeesSaved, result: res.ok ?? "attendance refused" } });
    revalidatePath("/employees");
    revalidatePath("/attendance");
  }
  return res;
}
