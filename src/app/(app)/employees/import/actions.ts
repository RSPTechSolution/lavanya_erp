"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { audit } from "@/lib/audit";
import { parseEmployeeWorkbook } from "@/lib/excel/employees";
import { applyEmployeeImport } from "@/lib/excel/applyImport";

export type ImportState = { errors?: { row: number; message: string }[]; ok?: string } | undefined;

export async function importEmployees(_: ImportState, form: FormData): Promise<ImportState> {
  const user = await requireUser();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { errors: [{ row: 0, message: "Choose an .xlsx file first." }] };
  const { rows, errors } = await parseEmployeeWorkbook(Buffer.from(await file.arrayBuffer()));
  if (errors.length) return { errors };
  if (rows.length === 0) return { errors: [{ row: 0, message: "The file has no employee rows under the header." }] };
  const r = await applyEmployeeImport(rows, user);
  if (r.errors) return { errors: r.errors };
  await audit(user.id, user.role === "HR" ? "HrEmployee" : "Employee", 0, "UPDATE", { import: { created: r.created, updated: r.updated, file: file.name } });
  revalidatePath("/employees");
  const month = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  const from = r.salaryMonths?.length ? ` Changed salaries apply from ${r.salaryMonths.map(month).join(", ")}.` : "";
  return { ok: `Imported ${rows.length} rows: ${r.created} new, ${r.updated} updated.${from}` };
}
