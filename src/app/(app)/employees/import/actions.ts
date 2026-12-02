"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { audit } from "@/lib/audit";
import { parseEmployeeWorkbook } from "@/lib/excel/employees";

export type ImportState = { errors?: { row: number; message: string }[]; ok?: string } | undefined;

export async function importEmployees(_: ImportState, form: FormData): Promise<ImportState> {
  const user = await requireUser();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { errors: [{ row: 0, message: "Choose an .xlsx file first." }] };
  const { rows, errors } = await parseEmployeeWorkbook(Buffer.from(await file.arrayBuffer()));
  if (errors.length) return { errors };
  if (rows.length === 0) return { errors: [{ row: 0, message: "The file has no employee rows under the header." }] };

  const shifts = await prisma.shift.findMany();
  const unknownShift = rows.find((r) => r.shiftName && !shifts.some((s) => s.name.toLowerCase() === r.shiftName!.toLowerCase()));
  if (unknownShift) return { errors: [{ row: unknownShift.row, message: `Shift "${unknownShift.shiftName}" does not exist. Create it under Shifts first, or leave the cell empty.` }] };

  // HR may not touch employees outside their scope, even by empCode.
  if (user.role === "HR") {
    const codes = rows.map((r) => r.employee.empCode);
    const hidden = await prisma.employee.findFirst({ where: { empCode: { in: codes }, pfEsiCovered: false } });
    if (hidden) {
      const r = rows.find((x) => x.employee.empCode === hidden.empCode)!;
      return { errors: [{ row: r.row, message: `EmpCode ${hidden.empCode} belongs to an employee you can't edit. Ask an admin.` }] };
    }
  }

  const effectiveFrom = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let created = 0;
  let updated = 0;
  await prisma.$transaction(async (tx) => {
    for (const r of rows) {
      const data = { ...r.employee, shiftId: r.shiftName ? shifts.find((s) => s.name.toLowerCase() === r.shiftName!.toLowerCase())!.id : null };
      if (user.role === "HR") data.pfEsiCovered = true;
      const existing = await tx.employee.findUnique({ where: { empCode: data.empCode }, include: { salaries: { orderBy: { effectiveFrom: "desc" }, take: 1 } } });
      const e = existing ? await tx.employee.update({ where: { id: existing.id }, data }) : await tx.employee.create({ data });
      if (existing) updated++;
      else created++;
      if (r.salary) {
        const cur = existing?.salaries[0];
        const same = cur && cur.basic === r.salary.basic && cur.da === r.salary.da && cur.hra === r.salary.hra && cur.conveyance === r.salary.conveyance && cur.otherAllowance === r.salary.otherAllowance;
        if (!same) await tx.salaryStructure.create({ data: { employeeId: e.id, effectiveFrom, ...r.salary, otRatePerHour: cur?.otRatePerHour ?? 0 } });
      }
    }
  }, { timeout: 60_000 });
  await audit(user.id, "Employee", 0, "UPDATE", { import: { created, updated, file: file.name } });
  revalidatePath("/employees");
  return { ok: `Imported ${rows.length} rows: ${created} new, ${updated} updated. Changed salaries apply from ${effectiveFrom.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}.` };
}
