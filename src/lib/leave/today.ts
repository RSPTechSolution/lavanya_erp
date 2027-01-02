import { prisma } from "@/lib/db";
import { employeeScope } from "@/lib/access";
import { getHrAttendanceDays } from "@/lib/hr/attendance";
import type { SessionUser } from "@/lib/session";
import { compareEmpCode, sortByCode } from "@/lib/empCode";

export type OnLeave = { id: number; name: string; code: string; leaveCode: string | null; half: boolean };

/** Who is on leave on `date`, as the user's side sees it: a whole day of Leave, or a half day whose other half is leave. */
export async function onLeaveToday(user: Pick<SessionUser, "role">, date: string): Promise<OnLeave[]> {
  const codes = new Map((await prisma.leaveType.findMany({ select: { id: true, code: true } })).map((x) => [x.id, x.code]));
  const isLeave = (d: { status: string; leaveTypeId: number | null }) => d.status === "L" || (d.status === "HD" && d.leaveTypeId != null);
  const out = (id: number, p: { name: string; empCode: string }, d: { status: string; leaveTypeId: number | null }): OnLeave =>
    ({ id, name: p.name, code: p.empCode, leaveCode: d.leaveTypeId != null ? (codes.get(d.leaveTypeId) ?? null) : null, half: d.status === "HD" });

  if (user.role === "HR") {
    const people = await prisma.hrEmployee.findMany({ where: { active: true }, select: { id: true, sourceEmployeeId: true, name: true, empCode: true }, orderBy: { empCode: "asc" } }).then((r) => sortByCode(r));
    const byId = new Map(people.map((p) => [p.id, p]));
    return (await getHrAttendanceDays(people, { date }))
      .filter(isLeave)
      .map((d) => out(d.hrEmployeeId, byId.get(d.hrEmployeeId)!, d))
      .sort((a, b) => compareEmpCode(a.code, b.code));
  }
  const days = await prisma.attendanceDay.findMany({
    where: { date, OR: [{ status: "L" }, { status: "HD", leaveTypeId: { not: null } }], employee: { ...employeeScope(user), active: true } },
    include: { employee: { select: { name: true, empCode: true } } },
    orderBy: { employee: { empCode: "asc" } },
  }).then((r) => sortByCode(r, (x) => x.employee.empCode));
  return days.map((d) => out(d.employeeId, d.employee, d));
}
