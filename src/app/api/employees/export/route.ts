import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { buildEmployeeWorkbook } from "@/lib/excel/employees";
import { newestSalaryFirst } from "@/lib/payroll/salary";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  const list =
    user.role === "HR"
      ? await prisma.hrEmployee.findMany({
          orderBy: { empCode: "asc" },
          include: { shift: true, salaries: { orderBy: newestSalaryFirst, take: 1 } },
        })
      : await prisma.employee.findMany({
          where: employeeScope(user),
          orderBy: { empCode: "asc" },
          include: { shift: true, salaries: { orderBy: newestSalaryFirst, take: 1 } },
        });
  const buf = await buildEmployeeWorkbook(list.map((e) => ({ ...e, shiftName: e.shift?.name ?? null, salary: e.salaries[0] ?? null })));
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="employees-${new Date().toISOString().slice(0, 10)}.xlsx"`,
    },
  });
}
