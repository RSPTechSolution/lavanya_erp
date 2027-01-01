import { prisma } from "@/lib/db";

const CLOSED = { in: ["FINAL" as const, "LOCKED" as const] };
const ym = (r: { year: number; month: number }) => `${r.year}-${String(r.month).padStart(2, "0")}`;

export type RemoveResult =
  | { ok: true; name: string; empCode: string }
  | { ok: false; reason: "gone" }
  | { ok: false; reason: "closed"; months: string[] };

/**
 * Delete an employee and everything of theirs, so the same person or ID can be added fresh.
 * Admin: the employee, their salary lines, punches, days, loans and draft slips, their HR copy with its
 * data, and the machine's log lines for their eSSL ID (so a new employee given that ID does not inherit
 * them). HR: only the HR copy and its data. Refused when their pay is in a final or locked month, because
 * those slips and PF/ESI files must not change.
 */
export async function removeEmployee(side: "ADMIN" | "HR", id: number): Promise<RemoveResult> {
  if (side === "HR") {
    const hr = await prisma.hrEmployee.findUnique({ where: { id } });
    if (!hr) return { ok: false, reason: "gone" };
    const months = await closedMonths([], [hr.id]);
    if (months.length) return { ok: false, reason: "closed", months };
    await prisma.hrEmployee.delete({ where: { id } });
    return { ok: true, name: hr.name, empCode: hr.empCode };
  }

  const e = await prisma.employee.findUnique({ where: { id }, include: { hrEmployee: true } });
  if (!e) return { ok: false, reason: "gone" };
  const months = await closedMonths([e.id], e.hrEmployee ? [e.hrEmployee.id] : []);
  if (months.length) return { ok: false, reason: "closed", months };
  const pins = [e.deviceUserId].filter((p): p is string => !!p);
  await prisma.$transaction([
    prisma.deviceLog.deleteMany({ where: { OR: [{ employeeId: e.id }, ...(pins.length ? [{ pin: { in: pins } }] : [])] } }),
    ...(e.hrEmployee ? [prisma.hrEmployee.delete({ where: { id: e.hrEmployee.id } })] : []),
    prisma.employee.delete({ where: { id: e.id } }),
  ]);
  return { ok: true, name: e.name, empCode: e.empCode };
}

async function closedMonths(employeeIds: number[], hrEmployeeIds: number[]): Promise<string[]> {
  const [a, h] = await Promise.all([
    employeeIds.length ? prisma.payslip.findMany({ where: { employeeId: { in: employeeIds }, run: { status: CLOSED } }, select: { run: { select: { year: true, month: true } } } }) : [],
    hrEmployeeIds.length ? prisma.hrPayslip.findMany({ where: { hrEmployeeId: { in: hrEmployeeIds }, run: { status: CLOSED } }, select: { run: { select: { year: true, month: true } } } }) : [],
  ]);
  return [...new Set([...a, ...h].map((s) => ym(s.run)))].sort();
}

/** Delete several employees one by one; those a final or locked month keeps are listed, the rest go. */
export async function removeEmployees(side: "ADMIN" | "HR", ids: number[]): Promise<{ deleted: number; kept: { name: string; empCode: string }[] }> {
  let deleted = 0;
  const kept: { name: string; empCode: string }[] = [];
  for (const id of [...new Set(ids)]) {
    const r = await removeEmployee(side, id);
    if (r.ok) deleted++;
    else if (r.reason === "closed") {
      const who = side === "HR"
        ? await prisma.hrEmployee.findUnique({ where: { id }, select: { name: true, empCode: true } })
        : await prisma.employee.findUnique({ where: { id }, select: { name: true, empCode: true } });
      if (who) kept.push(who);
    }
  }
  return { deleted, kept };
}
