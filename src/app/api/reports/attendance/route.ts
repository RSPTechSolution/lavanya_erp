import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { getHrAttendanceDays } from "@/lib/hr/attendance";
import { getSettingsMap } from "@/lib/settings";
import { monthDates, summarizeMonth, dayStatus } from "@/lib/attendance/summary";
import { monthName } from "@/lib/format";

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
  const weeklyOff = Number(settings["attendance.weeklyOff"]);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Register");
  ws.addRow([`${settings["company.name"]} — Attendance register — ${monthName(year, month)}`]).font = { bold: true, size: 13 };
  const h = ws.addRow(["Code", "Name", ...dates.map((d) => Number(d.slice(8))), "Present", "Half", "Leave", "Absent", "Missed", "OT hours"]);
  h.font = { bold: true, color: { argb: "FFFFFFFF" } };
  h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1C2620" } };
  for (const e of employees) {
    const mine = days.filter((d) => d.employeeId === e.id);
    const rec = new Map(mine.map((d) => [d.date, d.status]));
    const s = summarizeMonth({ year, month, days: mine, holidays, weeklyOff, doj: e.doj, dol: e.dol });
    ws.addRow([e.empCode, e.name, ...dates.map((d) => dayStatus(d, rec.get(d), holidays, weeklyOff)), s.present, s.halfDays, s.paidLeave, s.absent, s.missedPunch, Math.round((s.otMinutes / 60) * 10) / 10]);
  }
  ws.getColumn(2).width = 24;
  for (let i = 3; i < 3 + dates.length; i++) ws.getColumn(i).width = 4;
  return new Response(new Uint8Array(Buffer.from(await wb.xlsx.writeBuffer())), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="attendance-${m}.xlsx"` },
  });
}
