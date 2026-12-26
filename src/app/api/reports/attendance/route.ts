import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { getHrAttendanceDays } from "@/lib/hr/attendance";
import { getSettingsMap } from "@/lib/settings";
import { monthDates, summarizeMonth, dayStatus } from "@/lib/attendance/summary";
import { buildAttendanceRegister } from "@/lib/reports/attendanceRegister";
import { getLang } from "@/i18n/server";
import { loadTerms, personIn } from "@/lib/names/display";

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
        prisma.hrEmployee.findMany({ where: { active: true }, orderBy: { empCode: "asc" } }),
        prisma.holiday.findMany({ where: { date: { gte: dates[0], lte: dates[dates.length - 1] } } }),
        getSettingsMap(),
      ]);
      const d = await getHrAttendanceDays(emps, { from: dates[0], to: dates[dates.length - 1] });
      return [emps, d.map((x) => ({ ...x, employeeId: x.hrEmployeeId })), h, s] as const;
    }
    return Promise.all([
      prisma.employee.findMany({ where: { ...employeeScope(user), active: true }, orderBy: { empCode: "asc" } }),
      prisma.attendanceDay.findMany({ where: { date: { gte: dates[0], lte: dates[dates.length - 1] }, employee: employeeScope(user) } }),
      prisma.holiday.findMany({ where: { date: { gte: dates[0], lte: dates[dates.length - 1] } } }),
      getSettingsMap(),
    ]);
  })();
  const holidays = new Set(hol.map((h) => h.date));
  const lang = await getLang();
  const terms = lang === "en" ? new Map() : await loadTerms();
  const weeklyOff = Number(settings["attendance.weeklyOff"]);
  const rows = employees.map((e) => {
    const mine = days.filter((d) => d.employeeId === e.id);
    const rec = new Map(mine.map((d) => [d.date, d.status]));
    const s = summarizeMonth({ year, month, days: mine, holidays, weeklyOff, doj: e.doj, dol: e.dol });
    return { empCode: e.empCode, name: personIn(lang, e, terms).name, cells: dates.map((d) => dayStatus(d, rec.get(d), holidays, weeklyOff)), present: s.present, halfDays: s.halfDays, paidLeave: s.paidLeave, absent: s.absent, missedPunch: s.missedPunch, otHours: Math.round((s.otMinutes / 60) * 10) / 10 };
  });
  const buf = await buildAttendanceRegister({ company: settings["company.name"], year, month, dates, rows }, lang);
  return new Response(new Uint8Array(buf), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="attendance-${m}.xlsx"` },
  });
}
