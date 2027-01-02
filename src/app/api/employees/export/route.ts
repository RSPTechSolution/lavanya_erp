import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { buildEmployeeWorkbook } from "@/lib/excel/employees";
import { newestSalaryFirst } from "@/lib/payroll/salary";
import { sortByCode } from "@/lib/empCode";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  // ?ids=1,2,3 keeps only those people (the list's bulk bar); without it, everyone.
  const ids = (new URL(req.url).searchParams.get("ids") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const only = ids.length ? { id: { in: ids } } : {};
  const list =
    user.role === "HR"
      ? await prisma.hrEmployee.findMany({
          where: only,
          orderBy: { empCode: "asc" },
          include: { shift: true, salaries: { orderBy: newestSalaryFirst, take: 1 } },
        }).then((r) => sortByCode(r))
      : await prisma.employee.findMany({
          where: { ...employeeScope(user), ...only },
          orderBy: { empCode: "asc" },
          include: { shift: true, salaries: { orderBy: newestSalaryFirst, take: 1 } },
        }).then((r) => sortByCode(r));
  const buf = await buildEmployeeWorkbook(list.map((e) => ({ ...e, shiftName: e.shift?.name ?? null, salary: e.salaries[0] ?? null })));
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="employees-${new Date().toISOString().slice(0, 10)}.xlsx"`,
    },
  });
}
