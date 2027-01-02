import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { getHrAttendanceDays } from "@/lib/hr/attendance";
import { getSettingsMap } from "@/lib/settings";
import { monthDates, summarizeMonth, dayStatus } from "@/lib/attendance/summary";
import { buildAttendanceRegister } from "@/lib/reports/attendanceRegister";
import { getLang } from "@/i18n/server";
import { loadTerms, personIn } from "@/lib/names/display";
import { listLeaveTypes, leaveName } from "@/lib/leave/types";
import { sortByCode } from "@/lib/empCode";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  const m = new URL(req.url).searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(m)) return new Response("month=YYYY-MM required", { status: 400 });
  const year = Number(m.slice(0, 4));
  const month = Number(m.slice(5, 7));
  const dates = monthDates(year, month);
  const [employees, days, hol, settings] = await (async () => {
    if (user.role === "HR") {
      const [emps, h, s] = await Promise.all([
        prisma.hrEmployee.findMany({ where: { active: true }, orderBy: { empCode: "asc" } }).then((r) => sortByCode(r)),
        prisma.holiday.findMany({ where: { date: { gte: dates[0], lte: dates[dates.length - 1] } } }),
        getSettingsMap(),
      ]);
      const d = await getHrAttendanceDays(emps, { from: dates[0], to: dates[dates.length - 1] });
      return [emps, d.map((x) => ({ ...x, employeeId: x.hrEmployeeId })), h, s] as const;
    }
    return Promise.all([
      prisma.employee.findMany({ where: { ...employeeScope(user), active: true }, orderBy: { empCode: "asc" } }).then((r) => sortByCode(r)),
      prisma.attendanceDay.findMany({ where: { date: { gte: dates[0], lte: dates[dates.length - 1] }, employee: employeeScope(user) } }),
      prisma.holiday.findMany({ where: { date: { gte: dates[0], lte: dates[dates.length - 1] } } }),
      getSettingsMap(),
    ]);
  })();
  const holidays = new Set(hol.map((h) => h.date));
  const lang = await getLang();
  const terms = lang === "en" ? new Map() : await loadTerms();
  const weeklyOff = Number(settings["attendance.weeklyOff"]);
  const types = await listLeaveTypes();
  const codeOf = new Map(types.map((x) => [x.id, x.code]));
  const rows = employees.map((e) => {
    const mine = days.filter((d) => d.employeeId === e.id);
    const rec = new Map(mine.map((d) => [d.date, d.status]));
    const typeOf = new Map(mine.map((d) => [d.date, d.leaveTypeId]));
    const s = summarizeMonth({ year, month, days: mine, holidays, weeklyOff, doj: e.doj, dol: e.dol });
    const leaveByCode: Record<string, number> = {};
    const cells = dates.map((d) => {
      const st = dayStatus(d, rec.get(d), holidays, weeklyOff);
      const id = typeOf.get(d);
      const code = id != null ? codeOf.get(id) : undefined;
      if (st === "L") leaveByCode[code ?? "L"] = (leaveByCode[code ?? "L"] ?? 0) + 1;
      if (st === "HD" && code) leaveByCode[code] = (leaveByCode[code] ?? 0) + 0.5;
      return st === "L" && code ? code : st;
    });
    return { empCode: e.empCode, name: personIn(lang, e, terms).name, cells, present: s.present, halfDays: s.halfDays, paidLeave: s.paidLeave, absent: s.absent, missedPunch: s.missedPunch, otHours: Math.round((s.otMinutes / 60) * 10) / 10, leaveByCode };
  });
  const buf = await buildAttendanceRegister({ company: settings["company.name"], year, month, dates, rows, leaveTypes: types.map((x) => ({ code: x.code, name: leaveName(x, lang) })) }, lang);
  return new Response(new Uint8Array(buf), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="attendance-${m}.xlsx"` },
  });
}
