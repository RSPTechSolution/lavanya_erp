import { notFound } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import type { SessionUser } from "./session";

/** The one place that decides which employees a user may see. Every employee query goes through this. */
export function employeeScope(user: Pick<SessionUser, "role">): Prisma.EmployeeWhereInput {
  return user.role === "ADMIN" ? {} : { pfEsiCovered: true };
}

export async function getEmployeeForUser(user: Pick<SessionUser, "role">, id: number) {
  const e = await prisma.employee.findFirst({ where: { id, ...employeeScope(user) } });
  if (!e) notFound();
  return e;
}

export async function getHrEmployeeForUser(_user: Pick<SessionUser, "role">, id: number) {
  const e = await prisma.hrEmployee.findUnique({ where: { id } });
  if (!e) notFound();
  return e;
}

/** Of the ids a bulk form sent, the people this user may change: HR gets HR copies, Admin gets employees in scope. */
export async function scopeIds(user: Pick<SessionUser, "role">, asked: number[]): Promise<number[]> {
  const ids = [...new Set(asked.filter((n) => Number.isInteger(n) && n > 0))];
  if (!ids.length) return [];
  const rows = user.role === "HR"
    ? await prisma.hrEmployee.findMany({ where: { id: { in: ids } }, select: { id: true } })
    : await prisma.employee.findMany({ where: { id: { in: ids }, ...employeeScope(user) }, select: { id: true } });
  return rows.map((r) => r.id).sort((a, b) => a - b);
}
