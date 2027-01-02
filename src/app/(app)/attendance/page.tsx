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
import { ListView } from "@/components/list/ListView";
import { BulkDayBar } from "./BulkDayBar";
import { SelectAll } from "@/components/bulk/SelectAll";
import type { ListRow } from "@/lib/ui/list";
import { sortByCode } from "@/lib/empCode";

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ date?: string; show?: string; q?: string; dept?: string; tab?: string; page?: string; per?: string }> }) {
  const user = await requireUser();
  const { lang, t } = await getT();
  const sp = await searchParams;
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : ymd(new Date());
  // Old ?show= links still open the same tab.
  const tab = sp.tab ?? (sp.show === "attention" || sp.show === "mp" ? sp.show : undefined);
  const isHr = user.role === "HR";

  const [employees, byEmp, locked, holiday] = await (async () => {
    const year = Number(date.slice(0, 4));
    const month = Number(date.slice(5, 7));
    if (isHr) {
      const [emps, lck, hol] = await Promise.all([
        prisma.hrEmployee.findMany({ where: { active: true }, orderBy: { empCode: "asc" }, include: { shift: true } }).then((r) => sortByCode(r)),
        isMonthLocked(year, month, "HR"),
        prisma.holiday.findUnique({ where: { date } }),
      ]);
      const days = await getHrAttendanceDays(emps, { date });
      return [emps, new Map(days.map((d) => [d.hrEmployeeId, d])), lck, hol] as const;
    }
    const [emps, days, lck, hol] = await Promise.all([
      prisma.employee.findMany({ where: { ...employeeScope(user), active: true }, orderBy: { empCode: "asc" }, include: { shift: true } }).then((r) => sortByCode(r)),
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
  const rows: DayRowData[] = employees.map((e) => {
    const d = byEmp.get(e.id);
    const shown = personIn(lang, e, terms);
    return {
      employeeId: e.id, empCode: e.empCode, name: shown.name, department: shown.department, englishName: e.name, englishDepartment: e.department,
      shift: e.shift ? { name: e.shift.name, start: e.shift.start, end: e.shift.end, night: e.shift.end < e.shift.start } : null,
      inTime: d?.inTime ? fmtTime(d.inTime) : "", outTime: d?.outTime ? fmtTime(d.outTime) : "",
      worked: d ? fmtMinutes(d.workedMinutes) : "—", status: d?.status ?? null, override: d?.manualOverride ?? false,
      late: d?.lateMinutes ?? 0, ot: d?.otMinutes ? fmtMinutes(d.otMinutes) : "", remarks: d?.remarks ?? "",
      leaveTypeId: d?.leaveTypeId ?? null, leaveCode: d?.leaveTypeId != null ? (codeOf.get(d.leaveTypeId) ?? null) : null,
    };
  });
  const attention = (r: DayRowData) => r.status === "MP" || !r.status || r.status === "A";
  const list: ListRow[] = rows.map((r) => ({
    id: r.employeeId,
    text: [r.empCode, r.name, r.englishName, r.department ?? "", r.englishDepartment ?? ""].join(" ").toLowerCase(),
    dept: r.department ?? "",
    tags: [
      attention(r) ? "attention" : "", r.status === "MP" ? "mp" : "", r.status === "A" ? "absent" : "", r.late > 0 ? "late" : "",
      r.status === "L" || (r.status === "HD" && r.leaveTypeId != null) ? "leave" : "",
    ].filter(Boolean),
  }));
  const present = rows.filter((r) => r.status === "P" || r.status === "HD").length;
  const mp = rows.filter((r) => r.status === "MP").length;
  const tabs = [
    { key: "all", label: t("att.all") }, { key: "attention", label: t("att.needsAttention") }, { key: "mp", label: t("common.status.MP") },
    { key: "absent", label: t("att.tabAbsent") }, { key: "late", label: t("att.tabLate") }, { key: "leave", label: t("att.tabLeave") },
  ];
  const nice = longDateIn(lang, new Date(`${date}T00:00:00`));
  return (
    <>
      <div className="ph-head">
        <div><h1>{t("nav.attendance")}</h1><div className="sub">{nice}{holiday ? ` · ${t("att.holidayName", { name: holiday.name })}` : ""}</div></div>
        <span className="sp" />
        <DateNav date={date} />
        <Link className="btn" href={`/attendance/monthly?month=${date.slice(0, 7)}`}>{t("att.monthlyGrid")}</Link>
        <Link className="btn" href="/attendance/exceptions">{t("att.exceptions")}</Link>
        {!isHr && <Link className="btn p" href={`/attendance/import?month=${date.slice(0, 7)}`}>{t("att.import")}</Link>}
      </div>
      {locked && <div className="notice warn">{t("att.locked")}</div>}
      <section className="panel">
        <div className="panel-h">
          <h2>{t("att.dayRegister")}</h2><span className="m">{t("att.dayHint", { present, mp })}</span>
        </div>
        {rows.length === 0 ? (
          <div className="empty"><b>{t("att.noActive")}</b><Link href="/employees/new">{t("att.addFirst")}</Link></div>
        ) : (
          <>
          <BulkDayBar date={date} locked={locked} types={types.map((x) => ({ id: x.id, code: x.code, name: leaveName(x, lang) }))} />
          <ListView id="attendance" rows={list} tabs={tabs} initial={{ q: sp.q, dept: sp.dept, tab, page: Number(sp.page) || undefined, per: Number(sp.per) || undefined }}>
            <div className="tbl-wrap"><table className="tbl day-tbl">
              <thead><tr><th className="pick-cell"><SelectAll form="bulk-att" /></th><th>{t("att.employee")}</th><th>{t("emp.in")} – {t("emp.out")}</th><th>{t("emp.worked")}</th><th>{t("att.result")}</th><th>{t("att.setStatus")}</th><th></th></tr></thead>
              <tbody>{rows.map((r) => <DayRow key={`${r.employeeId}-${date}`} r={r} date={date} locked={locked} leave={leaveFor(r.employeeId)} />)}</tbody>
            </table></div>
          </ListView>
          </>
        )}
      </section>
    </>
  );
}
