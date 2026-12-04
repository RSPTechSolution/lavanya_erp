import { prisma } from "@/lib/db";
import { rebuildDays } from "./rebuild";
import { rebuildHrDays } from "@/lib/hr/attendance";

/**
 * Work out again, from the punches, the days of everyone on a shift (General also covers people with
 * no shift), after its rules change. Locked months and hand-set days are left as they are.
 */
export async function recalcShift(shiftId: number, from: string, to: string): Promise<void> {
  const shift = await prisma.shift.findUniqueOrThrow({ where: { id: shiftId } });
  const where = shift.name === "General" ? { OR: [{ shiftId }, { shiftId: null }] } : { shiftId };
  const [main, hr] = await Promise.all([
    prisma.employee.findMany({ where, select: { id: true } }),
    prisma.hrEmployee.findMany({ where, select: { id: true } }),
  ]);
  for (const e of main) await rebuildDays(e.id, from, to);
  for (const e of hr) await rebuildHrDays(e.id, from, to);
}
