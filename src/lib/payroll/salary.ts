import { prisma } from "@/lib/db";

/**
 * The salary in force is the one with the latest start date. When two share a date (saved twice for
 * the same day before saving updated in place), the one saved last wins: ids break the tie.
 */
export const newestSalaryFirst: [{ effectiveFrom: "desc" }, { id: "desc" }] = [{ effectiveFrom: "desc" }, { id: "desc" }];
export const oldestSalaryFirst: [{ effectiveFrom: "asc" }, { id: "asc" }] = [{ effectiveFrom: "asc" }, { id: "asc" }];

export type SalaryFigures = { effectiveFrom: Date; basic: number; da: number; hra: number; conveyance: number; otherAllowance: number; otRatePerHour: number };

/**
 * Save a salary from the form. A salary that already starts on that date is changed in place, so the
 * history keeps one line per date; any other date adds a line and earlier months keep the old salary.
 */
export async function saveSalary(side: "ADMIN" | "HR", ownerId: number, data: SalaryFigures): Promise<{ id: number; changed: boolean }> {
  if (side === "HR") {
    const same = await prisma.hrSalaryStructure.findFirst({ where: { hrEmployeeId: ownerId, effectiveFrom: data.effectiveFrom }, orderBy: { id: "desc" } });
    if (same) return { id: (await prisma.hrSalaryStructure.update({ where: { id: same.id }, data })).id, changed: true };
    return { id: (await prisma.hrSalaryStructure.create({ data: { hrEmployeeId: ownerId, ...data } })).id, changed: false };
  }
  const same = await prisma.salaryStructure.findFirst({ where: { employeeId: ownerId, effectiveFrom: data.effectiveFrom }, orderBy: { id: "desc" } });
  if (same) return { id: (await prisma.salaryStructure.update({ where: { id: same.id }, data })).id, changed: true };
  return { id: (await prisma.salaryStructure.create({ data: { employeeId: ownerId, ...data } })).id, changed: false };
}

const CLOSED = { in: ["FINAL" as const, "LOCKED" as const] };

/**
 * Delete one salary line of this person. Refused while a Final or Locked month paid this person from
 * it, because FORM-1 and the slips of that month read it; the answer names those months. A line that
 * was never in force (an older one from the same date, or one replaced the same month) always goes.
 * A line of someone else is left alone ({ ok: false, months: [] }).
 */
export async function deleteSalary(side: "ADMIN" | "HR", ownerId: number, id: number): Promise<{ ok: true } | { ok: false; months: string[] }> {
  const hr = side === "HR";
  const lines: { id: number; effectiveFrom: Date }[] = hr
    ? await prisma.hrSalaryStructure.findMany({ where: { hrEmployeeId: ownerId }, orderBy: oldestSalaryFirst, select: { id: true, effectiveFrom: true } })
    : await prisma.salaryStructure.findMany({ where: { employeeId: ownerId }, orderBy: oldestSalaryFirst, select: { id: true, effectiveFrom: true } });
  const at = lines.findIndex((l) => l.id === id);
  if (at < 0) return { ok: false, months: [] };
  const from = lines[at].effectiveFrom, next = lines[at + 1]?.effectiveFrom;

  const paid: { year: number; month: number }[] = hr
    ? (await prisma.hrPayslip.findMany({ where: { hrEmployeeId: ownerId, run: { status: CLOSED } }, select: { run: { select: { year: true, month: true } } } })).map((p) => p.run)
    : (await prisma.payslip.findMany({ where: { employeeId: ownerId, run: { status: CLOSED } }, select: { run: { select: { year: true, month: true } } } })).map((p) => p.run);
  // Payroll takes the newest line starting by the month's last moment.
  const inForce = ({ year, month }: { year: number; month: number }) => {
    const end = new Date(year, month, 0, 23, 59, 59);
    return from <= end && !(next && next <= end);
  };
  const months = [...new Set(paid.filter(inForce).map((r) => `${r.year}-${String(r.month).padStart(2, "0")}`))].sort();
  if (months.length) return { ok: false, months };

  if (hr) await prisma.hrSalaryStructure.delete({ where: { id } });
  else await prisma.salaryStructure.delete({ where: { id } });
  return { ok: true };
}
