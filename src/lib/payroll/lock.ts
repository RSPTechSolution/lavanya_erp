import { prisma } from "@/lib/db";

export class MonthLockedError extends Error {
  constructor(year: number, month: number) {
    super(`${year}-${String(month).padStart(2, "0")} is locked. Locked months cannot be changed.`);
  }
}

export async function assertMonthOpen(year: number, month: number, scope: "ADMIN" | "HR" = "ADMIN"): Promise<void> {
  const run =
    scope === "HR"
      ? await prisma.hrPayrollRun.findUnique({ where: { year_month: { year, month } } })
      : await prisma.payrollRun.findUnique({ where: { year_month: { year, month } } });
  if (run?.status === "LOCKED") throw new MonthLockedError(year, month);
}

export async function isMonthLocked(year: number, month: number, scope: "ADMIN" | "HR" = "ADMIN"): Promise<boolean> {
  const run =
    scope === "HR"
      ? await prisma.hrPayrollRun.findUnique({ where: { year_month: { year, month } } })
      : await prisma.payrollRun.findUnique({ where: { year_month: { year, month } } });
  return run?.status === "LOCKED";
}
