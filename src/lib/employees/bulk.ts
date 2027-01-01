import { prisma } from "@/lib/db";
import { rebuildDays } from "@/lib/attendance/rebuild";
import { rebuildHrDays } from "@/lib/hr/attendance";

type Side = "ADMIN" | "HR";

/** Active or inactive. Going inactive sets the leaving date to today when none is set; coming back keeps it. */
export async function bulkSetActive(side: Side, ids: number[], active: boolean): Promise<number> {
  if (!ids.length) return 0;
  const where = { id: { in: ids } };
  if (side === "ADMIN") {
    if (!active) await prisma.employee.updateMany({ where: { ...where, dol: null }, data: { dol: new Date() } });
    return (await prisma.employee.updateMany({ where, data: { active } })).count;
  }
  if (!active) await prisma.hrEmployee.updateMany({ where: { ...where, dol: null }, data: { dol: new Date() } });
  return (await prisma.hrEmployee.updateMany({ where, data: { active } })).count;
}

/** One department for everyone chosen. An empty name is refused. */
export async function bulkSetDepartment(side: Side, ids: number[], department: string): Promise<number> {
  const d = department.trim();
  if (!d) throw new Error("department");
  if (!ids.length) return 0;
  const where = { id: { in: ids } };
  return side === "ADMIN"
    ? (await prisma.employee.updateMany({ where, data: { department: d } })).count
    : (await prisma.hrEmployee.updateMany({ where, data: { department: d } })).count;
}

/**
 * Put everyone chosen on one shift, then work their days out again from the 1st of last month to `today`,
 * as the Shifts page does. Locked months and hand-set days stay as they are.
 */
export async function bulkAssignShift(side: Side, ids: number[], shiftId: number, today: string): Promise<number> {
  if (!ids.length) return 0;
  await prisma.shift.findUniqueOrThrow({ where: { id: shiftId } });
  const where = { id: { in: ids } };
  const n = side === "ADMIN"
    ? (await prisma.employee.updateMany({ where, data: { shiftId } })).count
    : (await prisma.hrEmployee.updateMany({ where, data: { shiftId } })).count;
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  const from = m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, "0")}-01`;
  for (const id of ids) await (side === "ADMIN" ? rebuildDays : rebuildHrDays)(id, from, today);
  return n;
}
