import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { processDeviceLogs } from "@/lib/essl/device";
import type { SessionUser } from "@/lib/session";
import type { ImportRow, parseEmployeeWorkbook } from "./employees";

type Rows = Awaited<ReturnType<typeof parseEmployeeWorkbook>>["rows"];
/** salaryMonths: the "2026-12" months the imported salaries start in (distinct, sorted). */
export type ImportResult = { errors?: { row: number; message: string }[]; created?: number; updated?: number; salaryMonths?: string[] };

type Structure = { id: number; effectiveFrom: Date; basic: number; da: number; hra: number; conveyance: number; otherAllowance: number; otRatePerHour: number };
type Figures = Omit<Structure, "id" | "effectiveFrom">;

const pad = (n: number) => String(n).padStart(2, "0");
const thisMonth = () => `${new Date().getFullYear()}-${pad(new Date().getMonth() + 1)}`;
/** The 1st of the row's Salary From month (local midnight, like every other effectiveFrom), or of this month. */
function startOf(r: ImportRow): Date {
  const [y, m] = (r.salaryFrom ?? thisMonth()).split("-").map(Number);
  return new Date(y, m - 1, 1);
}

/**
 * What the row's salary columns ask for, against the structures already on file:
 * a structure starting on the same 1st is updated; otherwise a new one is added unless nothing changed.
 * An empty OT Rate keeps the rate; salary columns left empty keep the figures.
 */
function salaryChange(r: ImportRow, structures: Structure[]): { update?: { id: number; data: Figures }; create?: Figures & { effectiveFrom: Date } } {
  if (!r.salary && r.otRate == null) return {};
  const from = startOf(r);
  const latest = [...structures].sort((a, b) => b.effectiveFrom.getTime() - a.effectiveFrom.getTime())[0];
  const sameDate = structures.find((s) => s.effectiveFrom.getTime() === from.getTime());
  const base = sameDate ?? latest;
  const figures: Figures = {
    ...(r.salary ?? { basic: base?.basic ?? 0, da: base?.da ?? 0, hra: base?.hra ?? 0, conveyance: base?.conveyance ?? 0, otherAllowance: base?.otherAllowance ?? 0 }),
    otRatePerHour: r.otRate ?? base?.otRatePerHour ?? 0,
  };
  if (sameDate) return { update: { id: sameDate.id, data: figures } };
  const same = latest && (Object.keys(figures) as (keyof Figures)[]).every((k) => latest[k] === figures[k]);
  return same ? {} : { create: { ...figures, effectiveFrom: from } };
}

/** Write parsed import rows in one transaction. Nothing is written if any row is refused. */
export async function applyEmployeeImport(rows: Rows, user: Pick<SessionUser, "id" | "role">): Promise<ImportResult> {
  const shifts = await prisma.shift.findMany();
  const unknownShift = rows.find((r) => r.shiftName && !shifts.some((s) => s.name.toLowerCase() === r.shiftName!.toLowerCase()));
  if (unknownShift) return { errors: [{ row: unknownShift.row, message: `Shift "${unknownShift.shiftName}" does not exist. Create it under Shifts first, or leave the cell empty.` }] };
  const shiftIdOf = (r: ImportRow) => (r.shiftName ? shifts.find((s) => s.name.toLowerCase() === r.shiftName!.toLowerCase())!.id : null);
  const salaryMonths = [...new Set(rows.filter((r) => r.salary || r.otRate != null).map((r) => r.salaryFrom ?? thisMonth()))].sort();

  let created = 0;
  let updated = 0;

  if (user.role === "HR") {
    await prisma.$transaction(
      async (tx) => {
        for (const r of rows) {
          const data = { ...r.employee, pfEsiCovered: true, shiftId: shiftIdOf(r) };
          const existing = await tx.hrEmployee.findUnique({ where: { empCode: data.empCode }, include: { salaries: true } });
          const { active: _a, dol: _d, ...updateData } = data;
          const e = existing ? await tx.hrEmployee.update({ where: { id: existing.id }, data: updateData }) : await tx.hrEmployee.create({ data });
          if (existing) updated++;
          else created++;
          const ch = salaryChange(r, existing?.salaries ?? []);
          if (ch.update) await tx.hrSalaryStructure.update({ where: { id: ch.update.id }, data: ch.update.data });
          if (ch.create) await tx.hrSalaryStructure.create({ data: { hrEmployeeId: e.id, ...ch.create } });
        }
      },
      { timeout: 60_000 },
    );
    return { created, updated, salaryMonths };
  }

  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    for (const r of rows) {
      const data = { ...r.employee, shiftId: shiftIdOf(r) };
      const existing = await tx.employee.findUnique({ where: { empCode: data.empCode }, include: { salaries: true } });
      // The sheet has no Active or DOL column: an update keeps whatever the employee record says.
      const { active: _a, dol: _d, ...updateData } = data;
      const e = existing ? await tx.employee.update({ where: { id: existing.id }, data: updateData }) : await tx.employee.create({ data });
      if (existing) updated++;
      else created++;
      const ch = salaryChange(r, existing?.salaries ?? []);
      if (ch.update) await tx.salaryStructure.update({ where: { id: ch.update.id }, data: ch.update.data });
      if (ch.create) await tx.salaryStructure.create({ data: { employeeId: e.id, ...ch.create } });
    }
  }, { timeout: 60_000 });
  const pins = rows.map((r) => r.employee.deviceUserId).filter((p): p is string => !!p);
  if (pins.length) await processDeviceLogs({ pins });
  return { created, updated, salaryMonths };
}
