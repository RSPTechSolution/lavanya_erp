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
