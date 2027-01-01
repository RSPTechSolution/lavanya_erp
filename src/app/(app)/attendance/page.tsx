import Link from "@/components/Link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { getHrAttendanceDays } from "@/lib/hr/attendance";
import { isMonthLocked } from "@/lib/payroll/lock";
import { fmtTime, fmtMinutes, ymd } from "@/lib/format";
import { DayRow, type DayRowData } from "./DayRow";
import { DateNav } from "./DateNav";
import { getT } from "@/i18n/server";
import { longDateIn } from "@/i18n";
import { loadTermsFor, personIn } from "@/lib/names/display";
import { listLeaveTypes, leaveName } from "@/lib/leave/types";
import { loadBalances } from "@/lib/leave/balance";
import type { LeaveOption } from "./LeaveRange";

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ date?: string; show?: string }> }) {
  const user = await requireUser();
  const { lang, t } = await getT();
  const sp = await searchParams;
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : ymd(new Date());
  const show = sp.show ?? "all";
  const isHr = user.role === "HR";

  const [employees, byEmp, locked, holiday] = await (async () => {
    const year = Number(date.slice(0, 4));
    const month = Number(date.slice(5, 7));
    if (isHr) {
      const [emps, lck, hol] = await Promise.all([
        prisma.hrEmployee.findMany({ where: { active: true }, orderBy: { empCode: "asc" }, include: { shift: true } }),
        isMonthLocked(year, month, "HR"),
        prisma.holiday.findUnique({ where: { date } }),
      ]);
      const days = await getHrAttendanceDays(emps, { date });
      return [emps, new Map(days.map((d) => [d.hrEmployeeId, d])), lck, hol] as const;
    }
    const [emps, days, lck, hol] = await Promise.all([
      prisma.employee.findMany({ where: { ...employeeScope(user), active: true }, orderBy: { empCode: "asc" }, include: { shift: true } }),
      prisma.attendanceDay.findMany({ where: { date, employee: employeeScope(user) } }),
      isMonthLocked(year, month, "ADMIN"),
      prisma.holiday.findUnique({ where: { date } }),
    ]);
    return [emps, new Map(days.map((d) => [d.employeeId, d])), lck, hol] as const;
  })();
  const terms = await loadTermsFor(lang);
  const [types, balances] = await Promise.all([listLeaveTypes(), loadBalances(isHr ? "HR" : "ADMIN", employees.map((e) => e.id), Number(date.slice(0, 4)))]);
  const codeOf = new Map(types.map((x) => [x.id, x.code]));
  const leaveFor = (id: number): LeaveOption[] => types.map((x) => ({ id: x.id, code: x.code, name: leaveName(x, lang), left: balances.get(id)?.get(x.id)?.balance ?? 0 }));
  let rows: DayRowData[] = employees.map((e) => {
    const d = byEmp.get(e.id);
    const shown = personIn(lang, e, terms);
    return {
      employeeId: e.id, empCode: e.empCode, name: shown.name, department: shown.department,
      shift: e.shift ? { name: e.shift.name, start: e.shift.start, end: e.shift.end, night: e.shift.end < e.shift.start } : null,
      inTime: d?.inTime ? fmtTime(d.inTime) : "", outTime: d?.outTime ? fmtTime(d.outTime) : "",
      worked: d ? fmtMinutes(d.workedMinutes) : "—", status: d?.status ?? null, override: d?.manualOverride ?? false,
      late: d?.lateMinutes ?? 0, ot: d?.otMinutes ? fmtMinutes(d.otMinutes) : "", remarks: d?.remarks ?? "",
      leaveTypeId: d?.leaveTypeId ?? null, leaveCode: d?.leaveTypeId != null ? (codeOf.get(d.leaveTypeId) ?? null) : null,
    };
  });
  const count = (f: (r: DayRowData) => boolean) => rows.filter(f).length;
  const counts = { all: rows.length, attention: count((r) => r.status === "MP" || !r.status || r.status === "A"), mp: count((r) => r.status === "MP"), present: count((r) => r.status === "P" || r.status === "HD") };
  if (show === "attention") rows = rows.filter((r) => r.status === "MP" || !r.status || r.status === "A");
  if (show === "mp") rows = rows.filter((r) => r.status === "MP");
  const nice = longDateIn(lang, new Date(`${date}T00:00:00`));
  return (
    <>
      <div className="ph-head">
        <div><h1>{t("nav.attendance")}</h1><div className="sub">{nice}{holiday ? ` · ${t("att.holidayName", { name: holiday.name })}` : ""}</div></div>
        <span className="sp" />
        <DateNav date={date} show={show} />
        <Link className="btn" href={`/attendance/monthly?month=${date.slice(0, 7)}`}>{t("att.monthlyGrid")}</Link>
        <Link className="btn" href="/attendance/exceptions">{t("att.exceptions")}</Link>
        {!isHr && <Link className="btn p" href={`/attendance/import?month=${date.slice(0, 7)}`}>{t("att.import")}</Link>}
      </div>
      {locked && <div className="notice warn">{t("att.locked")}</div>}
      <section className="panel">
        <div className="panel-h">
          <h2>{t("att.dayRegister")}</h2><span className="m">{t("att.dayHint", { present: counts.present, mp: counts.mp })}</span>
          <div className="r seg">
            <Link className={show === "all" ? "on" : ""} href={`?date=${date}&show=all`}>{t("att.all")} {counts.all}</Link>
            <Link className={show === "attention" ? "on" : ""} href={`?date=${date}&show=attention`}>{t("att.needsAttention")} {counts.attention}</Link>
            <Link className={show === "mp" ? "on" : ""} href={`?date=${date}&show=mp`}>{t("common.status.MP")} {counts.mp}</Link>
          </div>
        </div>
        {rows.length === 0 ? (
          <div className="empty"><b>{employees.length === 0 ? t("att.noActive") : t("att.nothingNeeds")}</b>{employees.length === 0 ? <Link href="/employees/new">{t("att.addFirst")}</Link> : t("att.switchAll")}</div>
        ) : (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>{t("emps.code")}</th><th>{t("att.employee")}</th><th>{t("emp.in")}</th><th>{t("emp.out")}</th><th>{t("emp.worked")}</th><th>{t("att.result")}</th><th>{t("att.setStatus")}</th><th></th></tr></thead>
            <tbody>{rows.map((r) => <DayRow key={`${r.employeeId}-${date}`} r={r} date={date} locked={locked} leave={leaveFor(r.employeeId)} />)}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
