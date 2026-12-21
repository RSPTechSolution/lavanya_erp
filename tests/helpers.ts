import { prisma } from "@/lib/db";

let n = 0;
export async function makeEmployee(data: Partial<{ empCode: string; name: string; pfEsiCovered: boolean; active: boolean; uan: string; esiIp: string; deviceUserId: string }> = {}) {
  n++;
  return prisma.employee.create({ data: { empCode: data.empCode ?? `T${Date.now()}${n}`, name: data.name ?? `Test ${n}`, ...data } });
}
export const ADMIN = { id: 1, name: "Admin", role: "ADMIN" as const };
export const HR = { id: 2, name: "HR", role: "HR" as const };
