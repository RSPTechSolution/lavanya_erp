import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { getHrAttendanceDays } from "@/lib/hr/attendance";
import { isMonthLocked } from "@/lib/payroll/lock";
import { addDays } from "@/lib/attendance/rebuild";
import { fmtTime, fmtMinutes, ymd } from "@/lib/format";
import { DayRow, type DayRowData } from "./DayRow";

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ date?: string; show?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : ymd(new Date());
  const show = sp.show ?? "all";
  const isHr = user.role === "HR";

  const [employees, byEmp, locked, holiday] = await (async () => {
    const year = Number(date.slice(0, 4));
    const month = Number(date.slice(5, 7));
    if (isHr) {
      const [emps, lck, hol] = await Promise.all([
        prisma.hrEmployee.findMany({ where: { active: true }, orderBy: { empCode: "asc" } }),
        isMonthLocked(year, month, "HR"),
        prisma.holiday.findUnique({ where: { date } }),
      ]);
      const days = await getHrAttendanceDays(emps, { date });
      return [emps, new Map(days.map((d) => [d.hrEmployeeId, d])), lck, hol] as const;
    }
    const [emps, days, lck, hol] = await Promise.all([
      prisma.employee.findMany({ where: { ...employeeScope(user), active: true }, orderBy: { empCode: "asc" } }),
      prisma.attendanceDay.findMany({ where: { date, employee: employeeScope(user) } }),
      isMonthLocked(year, month, "ADMIN"),
      prisma.holiday.findUnique({ where: { date } }),
    ]);
    return [emps, new Map(days.map((d) => [d.employeeId, d])), lck, hol] as const;
  })();
  let rows: DayRowData[] = employees.map((e) => {
    const d = byEmp.get(e.id);
    return {
      employeeId: e.id, empCode: e.empCode, name: e.name, department: e.department,
      inTime: d?.inTime ? fmtTime(d.inTime) : "", outTime: d?.outTime ? fmtTime(d.outTime) : "",
      worked: d ? fmtMinutes(d.workedMinutes) : "—", status: d?.status ?? null, override: d?.manualOverride ?? false,
      late: d?.lateMinutes ?? 0, ot: d?.otMinutes ? fmtMinutes(d.otMinutes) : "", remarks: d?.remarks ?? "",
    };
  });
  const count = (f: (r: DayRowData) => boolean) => rows.filter(f).length;
  const counts = { all: rows.length, attention: count((r) => r.status === "MP" || !r.status || r.status === "A"), mp: count((r) => r.status === "MP"), present: count((r) => r.status === "P" || r.status === "HD") };
  if (show === "attention") rows = rows.filter((r) => r.status === "MP" || !r.status || r.status === "A");
  if (show === "mp") rows = rows.filter((r) => r.status === "MP");
  const nice = new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return (
    <>
      <div className="ph-head">
        <div><h1>Attendance</h1><div className="sub">{nice}{holiday ? ` · Holiday: ${holiday.name}` : ""}</div></div>
        <span className="sp" />
        <Link className="btn" href={`?date=${addDays(date, -1)}&show=${show}`} aria-label="Previous day">←</Link>
        <form><input className="input" type="date" name="date" defaultValue={date} style={{ width: 160 }} aria-label="Date" /><input type="hidden" name="show" value={show} /></form>
        <Link className="btn" href={`?date=${addDays(date, 1)}&show=${show}`} aria-label="Next day">→</Link>
        <Link className="btn" href={`/attendance/monthly?month=${date.slice(0, 7)}`}>Monthly grid</Link>
        <Link className="btn" href="/attendance/exceptions">Exceptions</Link>
      </div>
      {locked && <div className="notice warn">This month is locked. Attendance can be viewed but not changed.</div>}
      <section className="panel">
        <div className="panel-h">
          <h2>Day register</h2><span className="m">{counts.present} present · {counts.mp} missed punch · type times, pick a status, then Save on the row</span>
          <div className="r seg">
            <Link className={show === "all" ? "on" : ""} href={`?date=${date}&show=all`}>All {counts.all}</Link>
            <Link className={show === "attention" ? "on" : ""} href={`?date=${date}&show=attention`}>Needs attention {counts.attention}</Link>
            <Link className={show === "mp" ? "on" : ""} href={`?date=${date}&show=mp`}>Missed punch {counts.mp}</Link>
          </div>
        </div>
        {rows.length === 0 ? (
          <div className="empty"><b>{employees.length === 0 ? "No active employees" : "Nothing needs attention on this day"}</b>{employees.length === 0 ? <Link href="/employees/new">Add employees first</Link> : "Switch to All to see everyone."}</div>
        ) : (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>Code</th><th>Employee</th><th>In</th><th>Out</th><th>Worked</th><th>Result</th><th>Set status</th><th></th></tr></thead>
            <tbody>{rows.map((r) => <DayRow key={`${r.employeeId}-${date}`} r={r} date={date} locked={locked} />)}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
