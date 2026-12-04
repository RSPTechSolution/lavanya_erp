import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { getHrLateArrivals, getHrMissedPunches } from "@/lib/hr/attendance";
import { fmtDate, fmtTime } from "@/lib/format";

export default async function ExceptionsPage() {
  const user = await requireUser();
  const [missed, late] = await (async () => {
    if (user.role === "HR") {
      const hrEmps = await prisma.hrEmployee.findMany({ select: { id: true, sourceEmployeeId: true, empCode: true, name: true, department: true } });
      const byId = new Map(hrEmps.map((e) => [e.id, e]));
      const [mp, lt] = await Promise.all([getHrMissedPunches(hrEmps), getHrLateArrivals(hrEmps, 50)]);
      return [
        mp.map((d) => ({ id: `${d.hrEmployeeId}-${d.date}`, date: d.date, inTime: d.inTime, employee: byId.get(d.hrEmployeeId)! })),
        lt.map((d) => ({ id: `${d.hrEmployeeId}-${d.date}`, date: d.date, inTime: d.inTime, lateMinutes: d.lateMinutes, employee: byId.get(d.hrEmployeeId)! })),
      ] as const;
    }
    return Promise.all([
      prisma.attendanceDay.findMany({ where: { status: "MP", employee: employeeScope(user) }, include: { employee: true }, orderBy: { date: "desc" } }),
      prisma.attendanceDay.findMany({ where: { lateMinutes: { gt: 0 }, employee: employeeScope(user) }, include: { employee: true }, orderBy: { date: "desc" }, take: 50 }),
    ]);
  })();
  return (
    <>
      <div className="ph-head"><div><h1>Exceptions</h1><div className="sub"><Link href="/attendance">Attendance</Link> · fix these before running payroll</div></div></div>
      <section className="panel">
        <div className="panel-h"><h2>Missed punches</h2><span className="m">{missed.length} open · these days are not paid until fixed</span></div>
        {missed.length === 0 ? <div className="empty"><b>No missed punches</b>Every recorded day has an in and an out time.</div> : (
          <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Date</th><th>Code</th><th>Employee</th><th>Department</th><th>Punch</th><th></th></tr></thead><tbody>
            {missed.map((d) => (
              <tr key={d.id}><td>{fmtDate(d.date)}</td><td><span className="code">{d.employee.empCode}</span></td><td>{d.employee.name}</td><td>{d.employee.department ?? "—"}</td><td className="t">In {fmtTime(d.inTime)} · out missing</td>
                <td className="r"><Link className="btn sm" href={`/attendance?date=${d.date}&show=mp`}>Fix on that day</Link></td></tr>
            ))}
          </tbody></table></div>
        )}
      </section>
      <section className="panel">
        <div className="panel-h"><h2>Late arrivals</h2><span className="m">Most recent 50</span></div>
        {late.length === 0 ? <div className="empty"><b>No late arrivals</b></div> : (
          <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Date</th><th>Employee</th><th>In</th><th className="r">Late by</th></tr></thead><tbody>
            {late.map((d) => <tr key={d.id}><td>{fmtDate(d.date)}</td><td>{d.employee.name}</td><td className="t">{fmtTime(d.inTime)}</td><td className="t r">{d.lateMinutes} min</td></tr>)}
          </tbody></table></div>
        )}
      </section>
    </>
  );
}
