import { prisma } from "@/lib/db";
import { employeeScope } from "@/lib/access";
import type { SessionUser } from "@/lib/session";
import { getHrAttendanceDays } from "@/lib/hr/attendance";
import { getSettingsMap } from "@/lib/settings";
import { monthDates } from "@/lib/attendance/summary";
import { DEFAULT_SHIFT } from "@/lib/attendance/rebuild";
import { ymd } from "@/lib/format";
import { countDays, performanceDays, type DayRecord, type PersonMonth, type SheetShift, type WagesRow } from "./companySheets";
import { oldestSalaryFirst } from "@/lib/payroll/salary";
import { loadTerms, personIn } from "@/lib/names/display";
import type { Lang } from "@/i18n/langs";
import { sortByCode } from "@/lib/empCode";

type U = Pick<SessionUser, "role">;

/**
 * Each person's month, by employee id: everyone active, or who left during or after it, or named in `ids`.
 * Name and designation are in `lang` where a translation exists, English otherwise.
 */
export async function loadPeople(user: U, year: number, month: number, ids?: number[], lang: Lang = "en"): Promise<Map<number, PersonMonth>> {
  const dates = monthDates(year, month);
  const between = { gte: dates[0], lte: dates[dates.length - 1] };
  const monthStart = new Date(year, month - 1, 1), monthEnd = new Date(year, month, 0);
  const who = ids
    ? { id: { in: ids } }
    : { OR: [{ doj: null }, { doj: { lte: monthEnd } }], AND: [{ OR: [{ active: true }, { dol: { gte: monthStart } }] }] };
  const args = { where: who, orderBy: { empCode: "asc" as const }, include: { shift: true } };
  const [settings, hol, general, types] = await Promise.all([getSettingsMap(), prisma.holiday.findMany({ where: { date: between } }), prisma.shift.findUnique({ where: { name: "General" } }), prisma.leaveType.findMany({ select: { id: true, code: true } })]);
  const leaveCodes = new Map(types.map((x) => [x.id, x.code]));
  const [employees, days] = await (async () => {
    if (user.role === "HR") {
      const emps = sortByCode(await prisma.hrEmployee.findMany(args));
      const d = await getHrAttendanceDays(emps, { from: between.gte, to: between.lte });
      return [emps, d.map((x) => ({ ...x, employeeId: x.hrEmployeeId }))] as const;
    }
    const emps = sortByCode(await prisma.employee.findMany({ ...args, where: { AND: [who, employeeScope(user)] } }));
    return [emps, await prisma.attendanceDay.findMany({ where: { date: between, employeeId: { in: emps.map((e) => e.id) } } })] as const;
  })();
  const byPerson = new Map<number, DayRecord[]>();
  for (const d of days) byPerson.set(d.employeeId, [...(byPerson.get(d.employeeId) ?? []), d]);
  const holidays = new Set(hol.map((h) => h.date));
  const fallback: SheetShift = general ?? { name: "General", start: DEFAULT_SHIFT.start, end: DEFAULT_SHIFT.end };
  const terms = lang === "en" ? new Map() : await loadTerms();
  return new Map(employees.map((e) => [e.id, {
    empCode: e.empCode, name: personIn(lang, e, terms).name, designation: personIn(lang, e, terms).designation ?? null,
    days: performanceDays({ year, month, days: byPerson.get(e.id) ?? [], holidays, weeklyOff: Number(settings["attendance.weeklyOff"] ?? 0), shift: e.shift ?? fallback, doj: e.doj, dol: e.dol, today: ymd(new Date()), leaveCodes }),
  }]));
}

type SlipEmployee = Pick<WagesRow, "empCode" | "name" | "fatherName" | "designation" | "deviceUserId" | "dob" | "mobile" | "dol" | "doj" | "esiIp" | "pfNo" | "uan" | "bankName" | "accountNo">;
type Slip = Pick<WagesRow, "paidDays" | "gross" | "otPay" | "pfEmployee" | "eps" | "pfEmployerEpf" | "esiEmployee" | "lwfEmployee" | "otherDeduction" | "totalDeductions" | "netPay"> & { employeeId: number; loanDeduction: number; advanceDeduction: number; employee: SlipEmployee };

/** FORM-1 rows: amounts from the payslips, days from attendance, rates and loan balances as they stood that month. */
export async function loadWages(user: U, year: number, month: number, slips: Slip[]): Promise<WagesRow[]> {
  const ids = slips.map((s) => s.employeeId);
  const monthEnd = new Date(year, month, 0);
  const hr = user.role === "HR";
  const ym = `${year}-${String(month).padStart(2, "0")}`;
  const current = { effectiveFrom: { lte: monthEnd } }, newest = oldestSalaryFirst;
  const started = { startMonth: { lte: ym } }, reps = { repayments: { include: { run: { select: { year: true, month: true } } } } };
  const [people, salaries, loans] = await Promise.all([
    loadPeople(user, year, month, ids),
    hr
      ? prisma.hrSalaryStructure.findMany({ where: { ...current, hrEmployeeId: { in: ids } }, orderBy: newest }).then((x) => x.map((s) => ({ ...s, employeeId: s.hrEmployeeId })))
      : prisma.salaryStructure.findMany({ where: { ...current, employeeId: { in: ids } }, orderBy: newest }),
    hr
      ? prisma.hrLoan.findMany({ where: { ...started, hrEmployeeId: { in: ids } }, include: reps }).then((x) => x.map((l) => ({ ...l, employeeId: l.hrEmployeeId })))
      : prisma.loan.findMany({ where: { ...started, employeeId: { in: ids } }, include: reps }),
  ]);
  const salary = new Map(salaries.map((s) => [s.employeeId, s])); // oldest first, so the newest wins
  const balance = new Map<number, number>();
  for (const l of loans) {
    // Repayments made in later months are added back.
    const later = l.repayments.filter((r) => r.run.year * 12 + r.run.month > year * 12 + month).reduce((a, r) => a + r.amount, 0);
    balance.set(l.employeeId, (balance.get(l.employeeId) ?? 0) + l.balance + later);
  }
  return slips.map((p) => {
    const e = p.employee, s = salary.get(p.employeeId), days = people.get(p.employeeId)?.days ?? [], c = countDays(days);
    return {
      empCode: e.empCode, name: e.name, fatherName: e.fatherName, designation: e.designation, deviceUserId: e.deviceUserId, dob: e.dob, mobile: e.mobile, dol: e.dol, doj: e.doj,
      esiIp: e.esiIp, pfNo: e.pfNo, uan: e.uan, bankName: e.bankName, accountNo: e.accountNo,
      rate: s ? s.basic + s.da + s.hra + s.conveyance + s.otherAllowance : 0, basicRate: s ? s.basic + s.da : 0, otRate: s?.otRatePerHour ?? 0,
      otMinutes: days.reduce((a, d) => a + d.minutes.ot, 0),
      work: c.present, off: c.weeklyOff + c.holiday, leave: c.leave, paidDays: p.paidDays,
      gross: p.gross, otPay: p.otPay, pfEmployee: p.pfEmployee, eps: p.eps, pfEmployerEpf: p.pfEmployerEpf, esiEmployee: p.esiEmployee, lwfEmployee: p.lwfEmployee,
      recovery: p.loanDeduction + p.advanceDeduction, otherDeduction: p.otherDeduction, loanBalance: Math.round(balance.get(p.employeeId) ?? 0), totalDeductions: p.totalDeductions, netPay: p.netPay,
    };
  });
}
