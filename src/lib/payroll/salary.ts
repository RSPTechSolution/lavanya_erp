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
