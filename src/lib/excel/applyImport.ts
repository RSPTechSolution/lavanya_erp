import { prisma } from "@/lib/db";
import { processDeviceLogs } from "@/lib/essl/device";
import type { SessionUser } from "@/lib/session";
import type { parseEmployeeWorkbook } from "./employees";

type Rows = Awaited<ReturnType<typeof parseEmployeeWorkbook>>["rows"];
export type ImportResult = { errors?: { row: number; message: string }[]; created?: number; updated?: number; effectiveFrom?: Date };

/** Write parsed import rows in one transaction. Nothing is written if any row is refused. */
export async function applyEmployeeImport(rows: Rows, user: Pick<SessionUser, "id" | "role">): Promise<ImportResult> {
  const shifts = await prisma.shift.findMany();
  const unknownShift = rows.find((r) => r.shiftName && !shifts.some((s) => s.name.toLowerCase() === r.shiftName!.toLowerCase()));
  if (unknownShift) return { errors: [{ row: unknownShift.row, message: `Shift "${unknownShift.shiftName}" does not exist. Create it under Shifts first, or leave the cell empty.` }] };

  const effectiveFrom = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let created = 0;
  let updated = 0;

  if (user.role === "HR") {
    await prisma.$transaction(
      async (tx) => {
        for (const r of rows) {
          const data = {
            ...r.employee,
            pfEsiCovered: true,
            shiftId: r.shiftName ? shifts.find((s) => s.name.toLowerCase() === r.shiftName!.toLowerCase())!.id : null,
          };
          const existing = await tx.hrEmployee.findUnique({
            where: { empCode: data.empCode },
            include: { salaries: { orderBy: { effectiveFrom: "desc" }, take: 1 } },
          });
          const { active: _a, dol: _d, ...updateData } = data;
          const e = existing ? await tx.hrEmployee.update({ where: { id: existing.id }, data: updateData }) : await tx.hrEmployee.create({ data });
          if (existing) updated++;
          else created++;
          if (r.salary) {
            const cur = existing?.salaries[0];
            const same =
              cur &&
              cur.basic === r.salary.basic &&
              cur.da === r.salary.da &&
              cur.hra === r.salary.hra &&
              cur.conveyance === r.salary.conveyance &&
              cur.otherAllowance === r.salary.otherAllowance;
            if (!same) {
              await tx.hrSalaryStructure.create({
                data: { hrEmployeeId: e.id, effectiveFrom, ...r.salary, otRatePerHour: cur?.otRatePerHour ?? 0 },
              });
            }
          }
        }
      },
      { timeout: 60_000 },
    );
    return { created, updated, effectiveFrom };
  }

  await prisma.$transaction(async (tx) => {
    for (const r of rows) {
      const data = { ...r.employee, shiftId: r.shiftName ? shifts.find((s) => s.name.toLowerCase() === r.shiftName!.toLowerCase())!.id : null };
      const existing = await tx.employee.findUnique({ where: { empCode: data.empCode }, include: { salaries: { orderBy: { effectiveFrom: "desc" }, take: 1 } } });
      // The sheet has no Active or DOL column: an update keeps whatever the employee record says.
      const { active: _a, dol: _d, ...updateData } = data;
      const e = existing ? await tx.employee.update({ where: { id: existing.id }, data: updateData }) : await tx.employee.create({ data });
      if (existing) updated++;
      else created++;
      if (r.salary) {
        const cur = existing?.salaries[0];
        const same = cur && cur.basic === r.salary.basic && cur.da === r.salary.da && cur.hra === r.salary.hra && cur.conveyance === r.salary.conveyance && cur.otherAllowance === r.salary.otherAllowance;
        if (!same) await tx.salaryStructure.create({ data: { employeeId: e.id, effectiveFrom, ...r.salary, otRatePerHour: cur?.otRatePerHour ?? 0 } });
      }
    }
  }, { timeout: 60_000 });
  const pins = rows.map((r) => r.employee.deviceUserId).filter((p): p is string => !!p);
  if (pins.length) await processDeviceLogs({ pins });
  return { created, updated, effectiveFrom };
}
