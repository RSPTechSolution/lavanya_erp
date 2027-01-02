import { Submit } from "@/components/Submit";
import { onLeaveToday } from "@/lib/leave/today";
import Link from "@/components/Link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { getHrAttendanceDays, getHrMissedPunches } from "@/lib/hr/attendance";
import { generateEmployeesAction } from "./employees/actions";
import { getSettingsMap } from "@/lib/settings";
import { Icon } from "@/components/Icon";
import { CountUp, DueRing, Embers, Gauge, GateFeed, MonthChart, PayFlow } from "@/components/Dash";
import { dailySeries, filingCountdown, payFlow, weekRate } from "@/lib/dashboard";
import { gateFeed } from "@/lib/gate";
import { loadTermsFor, personIn, termIn } from "@/lib/names/display";
import { inr, fmtTime, fmtMinutes, ymd } from "@/lib/format";
import { getT, type T } from "@/i18n/server";
import { longDateIn, monthNames, type MsgKey } from "@/i18n";
import { sortByCode } from "@/lib/empCode";

type View = "attention" | "all" | "ot";

const STAGES: MsgKey[] = ["dash.stagePunches", "dash.stageExceptions", "dash.stageRun", "dash.stageFinalize", "dash.stageFiles", "dash.stageLock"];
const STEPS: MsgKey[] = ["dash.step0", "dash.step1", "dash.step2", "dash.step3", "dash.step4", "dash.step5"];
const NUDGES: MsgKey[] = ["dash.nudge0", "dash.nudge1", "dash.nudge2", "dash.nudge3", "dash.nudge4", "dash.nudge5", "dash.nudge6"];

function greeting(d: Date): MsgKey {
  const h = d.getHours();
  return h < 12 ? "dash.morning" : h < 17 ? "dash.afternoon" : "dash.evening";
}

/** The month whose payroll is being worked on: last month until it is locked, then this month. */
async function workingMonth(now: Date, isHr: boolean) {
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  if (isHr) {
    const last = await prisma.hrPayrollRun.findUnique({ where: { year_month: { year: prev.getFullYear(), month: prev.getMonth() + 1 } } });
    if (last && last.status === "LOCKED") {
      return {
        year: now.getFullYear(),
        month: now.getMonth() + 1,
        run: await prisma.hrPayrollRun.findUnique({ where: { year_month: { year: now.getFullYear(), month: now.getMonth() + 1 } } }),
      };
    }
    return { year: prev.getFullYear(), month: prev.getMonth() + 1, run: last };
  }
  const last = await prisma.payrollRun.findUnique({ where: { year_month: { year: prev.getFullYear(), month: prev.getMonth() + 1 } } });
  if (last && last.status === "LOCKED") return { year: now.getFullYear(), month: now.getMonth() + 1, run: await prisma.payrollRun.findUnique({ where: { year_month: { year: now.getFullYear(), month: now.getMonth() + 1 } } }) };
  return { year: prev.getFullYear(), month: prev.getMonth() + 1, run: last };
}

/** Dates from `from` to `to` inclusive, as "YYYY-MM-DD". */
function dateRange(from: Date, to: Date) {
  const out: string[] = [];
  for (const d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) out.push(ymd(d));
  return out;
}

/** A 110×42 sparkline path through the values. */
function spark(values: number[]) {
  if (values.length < 2) return null;
  const max = Math.max(...values), min = Math.min(...values), span = max - min || 1;
  return values.map((v, i) => `${i ? "L" : "M"}${((i / (values.length - 1)) * 110).toFixed(1)} ${(36 - ((v - min) / span) * 30).toFixed(1)}`).join(" ");
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const user = await requireUser();
  const { lang, t } = await getT();
  const MONTHS = monthNames(lang);
  const short = (m: number) => (lang === "en" ? MONTHS[m].slice(0, 3) : MONTHS[m]);
  const isHr = user.role === "HR";
  const scope = employeeScope(user);
  const { view: v } = await searchParams;
  const view: View = v === "all" || v === "ot" ? v : "attention";
  const now = new Date();
  const today = ymd(now);

  const [wm, leaveToday] = await Promise.all([workingMonth(now, isHr), onLeaveToday(user, today)]);
  const mStart = new Date(wm.year, wm.month - 1, 1);
  const mEnd = new Date(wm.year, wm.month, 0);
  const mFrom = ymd(mStart), mTo = ymd(mEnd);
  const monthOver = now > new Date(wm.year, wm.month, 0, 23, 59, 59);
  const twoWeeks = dateRange(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13), now);

  const [settings, employees, todayDays, openMp, openMpAll, loans, lastRun, wmSlips, noUan, noIp, devices, holiday, generalShift, monthDays, recentDays, holidays, recovery, feed, mpMap, runMonths] =
    await (async () => {
      if (isHr) {
        const [s, emps, ls, lr, ws, nu, ni, devs, hol, gs, hols, rec, gf] = await Promise.all([
          getSettingsMap(),
          prisma.hrEmployee.findMany({ where: { active: true }, orderBy: { empCode: "asc" }, include: { shift: true } }).then((r) => sortByCode(r)),
          prisma.hrLoan.findMany({ where: { status: "OPEN" }, select: { balance: true, emi: true, hrEmployeeId: true } }),
          prisma.hrPayrollRun.findFirst({ where: { status: { in: ["FINAL", "LOCKED"] } }, orderBy: [{ year: "desc" }, { month: "desc" }], include: { payslips: true } }),
          wm.run ? prisma.hrPayslip.findMany({ where: { runId: wm.run.id } }) : Promise.resolve([]),
          prisma.hrEmployee.count({ where: { active: true, pfApplicable: true, OR: [{ uan: null }, { uan: "" }] } }),
          prisma.hrEmployee.count({ where: { active: true, esiApplicable: true, OR: [{ esiIp: null }, { esiIp: "" }] } }),
          prisma.device.findMany({ where: { enabled: true }, select: { lastSeen: true } }),
          prisma.holiday.findUnique({ where: { date: today } }),
          prisma.shift.findFirst({ orderBy: { id: "asc" } }),
          prisma.holiday.findMany({ where: { date: { gte: twoWeeks[0] < mFrom ? twoWeeks[0] : mFrom, lte: today > mTo ? today : mTo } } }),
          prisma.hrPayslip.groupBy({ by: ["runId"], where: { run: { status: { in: ["FINAL", "LOCKED"] } } }, _sum: { loanDeduction: true, advanceDeduction: true } }),
          gateFeed(user, now, 5, lang),
        ]);
        const [td, md, rd, mpList, rm] = await Promise.all([
          getHrAttendanceDays(emps, { date: today }),
          getHrAttendanceDays(emps, { from: mFrom, to: mTo }),
          getHrAttendanceDays(emps, { from: twoWeeks[0], to: today }),
          getHrMissedPunches(emps, { from: mFrom }),
          prisma.hrPayrollRun.findMany({ where: { id: { in: rec.map((r) => r.runId) } }, select: { id: true, year: true, month: true } }),
        ]);
        const mpByDayMap = new Map<string, number>();
        for (const d of mpList) {
          if (d.date >= twoWeeks[7]) mpByDayMap.set(d.date, (mpByDayMap.get(d.date) ?? 0) + 1);
        }
        return [
          s,
          emps,
          td.map((d) => ({ ...d, employeeId: d.hrEmployeeId })),
          mpList.filter((d) => d.date <= mTo).length,
          mpList.length,
          ls.map((l) => ({ balance: l.balance, emi: l.emi, employeeId: l.hrEmployeeId })),
          lr,
          ws,
          nu,
          ni,
          devs,
          hol,
          gs,
          md,
          rd,
          hols,
          rec,
          gf,
          mpByDayMap,
          rm,
        ] as const;
      }

      const [s, emps, td, om, oma, ls, lr, ws, nu, ni, devs, hol, gs, md, rd, hols, rec, gf, mpByDay] = await Promise.all([
        getSettingsMap(),
        prisma.employee.findMany({ where: { ...scope, active: true }, orderBy: { empCode: "asc" }, include: { shift: true } }).then((r) => sortByCode(r)),
        prisma.attendanceDay.findMany({ where: { date: today, employee: scope } }),
        prisma.attendanceDay.count({ where: { status: "MP", date: { gte: mFrom, lte: mTo }, employee: scope } }),
        prisma.attendanceDay.count({ where: { status: "MP", date: { gte: mFrom }, employee: scope } }),
        prisma.loan.findMany({ where: { status: "OPEN", employee: scope }, select: { balance: true, emi: true, employeeId: true } }),
        prisma.payrollRun.findFirst({ where: { status: { in: ["FINAL", "LOCKED"] } }, orderBy: [{ year: "desc" }, { month: "desc" }], include: { payslips: { where: { employee: scope } } } }),
        wm.run ? prisma.payslip.findMany({ where: { runId: wm.run.id, employee: scope } }) : Promise.resolve([]),
        prisma.employee.count({ where: { ...scope, active: true, pfApplicable: true, OR: [{ uan: null }, { uan: "" }] } }),
        prisma.employee.count({ where: { ...scope, active: true, esiApplicable: true, OR: [{ esiIp: null }, { esiIp: "" }] } }),
        prisma.device.findMany({ where: { enabled: true }, select: { lastSeen: true } }),
        prisma.holiday.findUnique({ where: { date: today } }),
        prisma.shift.findFirst({ orderBy: { id: "asc" } }),
        prisma.attendanceDay.findMany({ where: { date: { gte: mFrom, lte: mTo }, employee: { ...scope, active: true } }, select: { date: true, status: true, lateMinutes: true, otMinutes: true } }),
        prisma.attendanceDay.findMany({ where: { date: { gte: twoWeeks[0], lte: today }, employee: { ...scope, active: true } }, select: { date: true, status: true, lateMinutes: true, otMinutes: true } }),
        prisma.holiday.findMany({ where: { date: { gte: twoWeeks[0] < mFrom ? twoWeeks[0] : mFrom, lte: today > mTo ? today : mTo } } }),
        prisma.payslip.groupBy({ by: ["runId"], where: { employee: scope, run: { status: { in: ["FINAL", "LOCKED"] } } }, _sum: { loanDeduction: true, advanceDeduction: true } }),
        gateFeed(user, now, 5, lang),
        prisma.attendanceDay.groupBy({ by: ["date"], where: { status: "MP", date: { gte: twoWeeks[7] }, employee: scope }, _count: true }),
      ]);
      const rm = await prisma.payrollRun.findMany({ where: { id: { in: rec.map((r) => r.runId) } }, select: { id: true, year: true, month: true } });
      return [s, emps, td, om, oma, ls, lr, ws, nu, ni, devs, hol, gs, md, rd, hols, rec, gf, new Map(mpByDay.map((r) => [r.date, r._count])), rm] as const;
    })();

  // Today
  const rec = new Map(todayDays.map((d) => [d.employeeId, d]));
  const weeklyOffDay = Number(settings["attendance.weeklyOff"] ?? 0);
  const weeklyOff = weeklyOffDay === now.getDay();
  // Once the shift has ended on a working day, no punch at all means absent.
  const dayOver = !holiday && !weeklyOff && now >= new Date(`${today}T${generalShift?.end ?? "17:00"}:00`);
  const count = { P: 0, HD: 0, MP: 0, A: 0, L: 0, none: 0 };
  for (const e of employees) {
    const d = rec.get(e.id);
    if (!d) count[dayOver ? "A" : "none"]++;
    else if (d.status === "P") count.P++;
    else if (d.status === "HD") count.HD++;
    else if (d.status === "MP") count.MP++;
    else if (d.status === "L") count.L++;
    else if (d.status === "A") count.A++;
  }
  const headcount = employees.length;
  const inToday = count.P + count.HD + count.MP;
  const otToday = todayDays.reduce((t, d) => t + d.otMinutes, 0);
  const otPeople = todayDays.filter((d) => d.otMinutes > 0).length;
  const loanTotal = loans.reduce((t, l) => t + l.balance, 0);
  const loanEmi = loans.reduce((t, l) => t + Math.min(l.emi, l.balance), 0);
  const loanPeople = new Set(loans.map((l) => l.employeeId)).size;
  const lastSync = devices.reduce<Date | null>((m, d) => (d.lastSeen && (!m || d.lastSeen > m) ? d.lastSeen : m), null);

  // Series for the chart and sparklines
  const holidaySet = new Set(holidays.map((h) => h.date));
  const isOff = (d: string) => holidaySet.has(d) || new Date(`${d}T00:00:00`).getDay() === weeklyOffDay;
  const monthDates = dateRange(mStart, mEnd < now ? mEnd : now);
  const monthSeries = dailySeries(monthDays, monthDates, new Set(monthDates.filter(isOff)));
  const recent = dailySeries(recentDays, twoWeeks, new Set(twoWeeks.filter(isOff)));
  const thisWeek = recent.slice(7), lastWeek = recent.slice(0, 7);
  const rate = weekRate(thisWeek, headcount), prevRate = weekRate(lastWeek, headcount);
  const rateDelta = rate != null && prevRate != null ? rate - prevRate : null;
  const presentSpark = spark(thisWeek.filter((p) => !p.off).map((p) => p.present));
  const otSpark = spark(thisWeek.map((p) => p.otMinutes));
  const mpBars = twoWeeks.slice(7).map((d) => mpMap.get(d) ?? 0);
  const mpMax = Math.max(1, ...mpBars);
  const recoverySeries = recovery
    .map((r) => ({ key: (runMonths.find((m) => m.id === r.runId)?.year ?? 0) * 12 + (runMonths.find((m) => m.id === r.runId)?.month ?? 0), v: (r._sum.loanDeduction ?? 0) + (r._sum.advanceDeduction ?? 0) }))
    .sort((a, b) => a.key - b.key)
    .slice(-6)
    .map((r) => r.v);
  const loanSpark = spark(recoverySeries);

  // Month-end stage
  const run = wm.run;
  const stage = run?.status === "LOCKED" ? 6 : run?.status === "FINAL" ? 4 : run ? 3 : !monthOver ? 0 : openMp > 0 ? 1 : 2;
  const mName = MONTHS[wm.month - 1];
  const filing = filingCountdown(wm.year, wm.month, now);
  const stageNote = [
    lastSync ? t("dash.synced", { time: fmtTime(lastSync) }) : devices.length ? t("dash.waitingDevice") : t("dash.noDeviceOn"),
    openMp ? t("dash.nOpen", { n: openMp }) : t("dash.noneOpen"),
    monthOver ? (run ? t("dash.draftReady") : t("dash.readyToRun")) : t("dash.after", { date: `${mEnd.getDate()} ${short(wm.month - 1)}` }),
    run && run.status !== "DRAFT" ? t("dash.done") : t("dash.slipsLoans"),
    t("dash.forWorkers"),
    isHr ? "HR" : t("dash.admin"),
  ];
  const stageLine = stage >= 6 ? t("dash.lockedLine") : t("dash.stepLine", { n: stage + 1, what: t(STEPS[stage]) });
  const nudge = openMpAll
    ? (openMpAll === 1 ? t("dash.nudgeOne", { month: mName }) : t("dash.nudgeMany", { n: openMpAll, month: mName }))
    : t(NUDGES[stage], { month: mName });

  // Rows for the attendance panel
  const rows = employees
    .map((e) => ({ e, d: rec.get(e.id) }))
    .filter(({ d }) => {
      if (view === "all") return true;
      if (view === "ot") return (d?.otMinutes ?? 0) > 0;
      return !d || d.status === "MP" || d.status === "A" || d.status === "HD" || d.lateMinutes > 0;
    })
    .sort((a, b) => rank(a.d) - rank(b.d));

  // Last finalized payroll and the coming filing
  const flow = lastRun ? payFlow(lastRun.payslips) : null;
  const ecr = wmSlips.reduce((t, p) => t + p.pfEmployee + p.eps + p.pfEmployerEpf, 0);
  const esi = wmSlips.reduce((t, p) => t + p.esiEmployee + p.esiEmployer, 0);

  // Departments on the floor today, named in the screen's language
  const terms = await loadTermsFor(lang);
  const deptMap = new Map<string, { n: number; s: number }>();
  for (const e of employees) {
    const k = termIn(lang, "department", e.department?.trim() || null, terms) || t("dash.other");
    const x = deptMap.get(k) ?? { n: 0, s: 0 };
    x.s++;
    const d = rec.get(e.id);
    if (d && (d.status === "P" || d.status === "HD" || d.status === "MP")) x.n++;
    deptMap.set(k, x);
  }
  const depts = [...deptMap.entries()].sort((a, b) => b[1].s - a[1].s).slice(0, 7);

  const dayNote = holiday ? ` · ${t("dash.holidayNote", { name: holiday.name })}` : weeklyOff ? ` · ${t("dash.weeklyOff")}` : generalShift ? ` · ${t("dash.shiftNote", { name: generalShift.name, start: generalShift.start, end: generalShift.end })}` : "";
  const firstName = user.name.split(" ")[0];

  return (
    <>
      <section className="card dash-hero">
        <Embers />
        <div className="bands" aria-hidden="true"><i className="a" /><i className="b" /><i className="c" /></div>
        <div className="hello">
          <small>{longDateIn(lang, now)}{dayNote}</small>
          <h1>{t("dash.hello", { greeting: t(greeting(now)), name: firstName })}</h1>
          <p>
            {holiday || weeklyOff ? <>{t("dash.todayIs", { what: holiday ? holiday.name : t("dash.theWeeklyOff") })} </> : <><b>{t("dash.inOf", { n: inToday, total: headcount })}</b> {t(inToday === 1 ? "dash.isIn" : "dash.areIn")}{count.none ? `, ${t("dash.notInYet", { n: count.none })}` : ""}. </>}
            {nudge}
          </p>
          <div className="actions">
            {isHr && headcount === 0 && <form action={generateEmployeesAction}><Submit className="btn p">{t("emps.generate")}</Submit></form>}
            {openMpAll > 0 && <Link className="btn p" href="/attendance/exceptions">{openMpAll === 1 ? t("dash.fixOne") : t("dash.fixMany", { n: openMpAll })}</Link>}
            <Link className={`btn${openMpAll || (isHr && headcount === 0) ? "" : " p"}`} href="/payroll">{t("dash.runPayroll")}</Link>
            <Link className="btn" href={`/attendance?date=${today}`}>{t("dash.addAttendance")}</Link>
            <form action="/employees" style={{ position: "relative", width: 230 }}>
              <span style={{ position: "absolute", left: 11, top: 11, color: "var(--s4)" }}><Icon name="search" size={16} /></span>
              <input className="input" name="q" placeholder={t("dash.searchPh")} style={{ paddingLeft: 34, height: 38 }} aria-label={t("dash.searchLabel")} />
            </form>
          </div>
        </div>
        <Gauge inCount={count.P + count.HD} missed={count.MP} total={headcount} />
      </section>

      <section className="kpis">
        <Link className="card kpi" href={`/attendance/monthly`}>
          <small><i><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#8fd14f" strokeWidth="1.8"><path d="M5 12l4 4 10-10" /></svg></i>{t("dash.attWeek")}</small>
          <b className="n">{rate == null ? "—" : `${rate.toFixed(1)}%`}</b>
          <em className={rateDelta == null ? "" : rateDelta >= 0 ? "up" : "dn"}>{rateDelta == null ? t("dash.ofStaff") : t("dash.ptsVs", { arrow: rateDelta >= 0 ? "▲" : "▼", n: Math.abs(rateDelta).toFixed(1) })}</em>
          {presentSpark && <svg className="spark" viewBox="0 0 110 42" aria-hidden="true"><path className="draw" stroke="#8fd14f" d={presentSpark} pathLength={1} style={{ ["--len" as string]: 1, ["--d" as string]: ".5s" }} /></svg>}
        </Link>
        <Link className="card kpi" href="/attendance/exceptions">
          <small><i><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#ff7a2e" strokeWidth="1.8"><path d="M12 8v5M12 16.5v.5M10.3 3.9L2.6 17.5A2 2 0 004.3 20.5h15.4a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" /></svg></i>{t("dash.missedPunches")}</small>
          <b className="n" style={openMpAll ? { color: "var(--or)" } : undefined}><CountUp to={openMpAll} /></b>
          <em className={openMpAll ? "dn" : ""}>{openMpAll ? t("dash.fixBefore") : t("dash.noneOpen")}</em>
          <svg className="spark" viewBox="0 0 110 42" aria-hidden="true"><g className="fadein" style={{ ["--d" as string]: ".6s" }} fill="#ff7a2e">
            {mpBars.map((n, i) => { const h = Math.max(3, (n / mpMax) * 40); return <rect key={i} x={2 + i * 16} y={42 - h} width={10} height={h} rx={3} opacity={i === mpBars.length - 1 ? 1 : 0.35} />; })}
          </g></svg>
        </Link>
        <Link className="card kpi" href={`/?view=ot`}>
          <small><i><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#f5b14a" strokeWidth="1.8"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg></i>{t("dash.otToday")}</small>
          <b className="n">{otToday ? fmtMinutes(otToday) : "0h"}</b>
          <em>{otPeople === 1 ? t("dash.oneEmployee") : t("dash.nEmployees", { n: otPeople })}</em>
          {otSpark && <svg className="spark" viewBox="0 0 110 42" aria-hidden="true"><path className="draw" stroke="#f5b14a" d={otSpark} pathLength={1} style={{ ["--len" as string]: 1, ["--d" as string]: ".6s" }} /></svg>}
        </Link>
        <Link className="card kpi" href="/loans">
          <small><i><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#d0566a" strokeWidth="1.8"><path d="M4 7h16v10H4zM12 10v4" /></svg></i>{t("dash.loans")}</small>
          <b className="n"><CountUp to={Math.round(loanTotal)} format="inr" /></b>
          <em>{loanPeople === 1 ? t("dash.oneEmployee") : t("dash.nEmployees", { n: loanPeople })}{loanEmi ? ` · ${t("dash.dueMonth", { amount: inr(loanEmi) })}` : ""}</em>
          {loanSpark && <svg className="spark" viewBox="0 0 110 42" aria-hidden="true"><path className="draw" stroke="#d0566a" d={loanSpark} pathLength={1} style={{ ["--len" as string]: 1, ["--d" as string]: ".7s" }} /></svg>}
        </Link>
      </section>

      <section className="temper">
        <div><h2>{t("dash.monthPayroll", { month: mName })}</h2><p>{stageLine}</p></div>
        <div>
          <div className="stages">{STAGES.map((s, i) => <div key={s} className={`stg${i < stage ? " done" : i === stage ? " hot" : ""}`} />)}</div>
          <div className="lbl">{STAGES.map((s, i) => <span key={s} className={i === stage ? "hot" : ""}><b>{t(s)}</b>{stageNote[i]}</span>)}</div>
        </div>
      </section>

      <section className="dash-row">
        <div className="card ch"><MonthChart points={monthSeries} headcount={headcount} monthLabel={mName} monthShort={short(wm.month - 1)} /></div>
        <div className="card ch">
          <h3>{lastRun ? t("dash.whereWent", { month: MONTHS[lastRun.month - 1] }) : t("dash.whereGoes")} <span>{flow ? t("dash.gross", { amount: inr(flow.gross) }) : ""}</span>
            {lastRun && <a className="row-link" style={{ marginLeft: "auto", fontSize: 12.5 }} href={`/api/payroll/${lastRun.id}/sheet.xlsx`}>{t("dash.salarySheet")}</a>}
          </h3>
          {flow && flow.gross > 0 ? <PayFlow gross={flow.gross} parts={flow.parts} /> : (
            <div className="empty" style={{ margin: "auto" }}><b>{t("dash.noFinal")}</b><Link href="/payroll">{t("dash.runPayroll")}</Link> {t("dash.onceClean")}</div>
          )}
        </div>
      </section>

      <section className="dash-bot">
        <div className="card mini">
          <h4>{t("dash.floor")} <span>{t("dash.inStrength")}</span></h4>
          {depts.length === 0 ? <div className="muted">{t("dash.noEmployees")}</div> : depts.map(([n, x], i) => (
            <div className="dept" key={n}><span title={n}>{n}</span><div className="bar"><i style={{ width: `${(x.n / x.s) * 100}%`, ["--d" as string]: `${0.6 + i * 0.07}s` }} /></div><b className="n">{x.n}/{x.s}</b></div>
          ))}
        </div>
        <div className="card mini"><GateFeed initial={feed} /></div>
        <div className="card mini leave-today">
          <h4>{t("dash.onLeave")} <span>{leaveToday.length === 1 ? t("dash.onLeaveOne") : t("dash.onLeaveN", { n: leaveToday.length })}</span></h4>
          {leaveToday.length === 0 ? <div className="lt-none"><span className="lt-ok" aria-hidden>✓</span>{t("dash.onLeaveNone")}</div> : (
            <ul className="lt-list">
              {leaveToday.slice(0, 8).map((p, i) => (
                <li key={p.id} style={{ ["--i" as string]: i }}><span className="chip leave-code">{p.half ? "½ " : ""}{p.leaveCode ?? "L"}</span><span className="lt-name">{p.name}</span><span className="code">{p.code}</span></li>
              ))}
            </ul>
          )}
          <div className="lt-foot">
            {leaveToday.length > 8 && <span className="muted">{t("dash.onLeaveMore", { n: leaveToday.length - 8 })}</span>}
            <Link className="row-link" href={`/attendance?date=${today}&tab=leave`}>{t("dash.onLeaveOpen")} →</Link>
          </div>
        </div>
        <div className="card mini">
          <h4>{t("dash.nextFiling")} <span>EPFO + ESIC · {mName}</span></h4>
          <div className="due">
            <DueRing daysLeft={filing.daysLeft} fill={filing.fill} />
            <ul>
              <li><b>{filing.daysLeft === 1 ? t("dash.oneDayLeft") : t("dash.nDaysLeft", { n: filing.daysLeft })}</b> {t("dash.leftToFile")}</li>
              <li>PF ECR · <b>{wmSlips.length ? inr(ecr) : t("dash.afterPayroll")}</b></li>
              <li>ESI · <b>{wmSlips.length ? inr(esi) : t("dash.afterPayroll")}</b></li>
              <li>{t("dash.dueWord")} <b>{filing.due.getDate()} {MONTHS[filing.due.getMonth()]}</b></li>
            </ul>
          </div>
          {(noUan > 0 || noIp > 0) && (
            <div className="notice warn" style={{ marginTop: 12, padding: "8px 12px", fontSize: 12.5 }}>
              <b>{t("dash.fixFirst")}</b> {noUan > 0 && t("dash.noUan", { n: noUan })}{noUan > 0 && noIp > 0 && " · "}{noIp > 0 && t("dash.noIp", { n: noIp })}
            </div>
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-h">
          <h2>{t("dash.attToday")}</h2>
          <span className="m">{devices.length ? (devices.length === 1 ? t("dash.fromDevice") : t("dash.fromDevices", { n: devices.length })) : t("dash.manual")}</span>
          <div className="r">
            <div className="seg">
              <Link className={view === "attention" ? "on" : ""} href="/?view=attention">{t("dash.needsAttention")}</Link>
              <Link className={view === "all" ? "on" : ""} href="/?view=all">{t("dash.all", { n: headcount })}</Link>
              <Link className={view === "ot" ? "on" : ""} href="/?view=ot">{t("dash.modeOt")}</Link>
            </div>
          </div>
        </div>
        {rows.length === 0 ? (
          <div className="empty">
            <b>{headcount === 0 ? (isHr ? t("dash.noHr") : t("dash.noEmps")) : view === "ot" ? t("dash.noOt") : t("dash.nothingNeeds")}</b>
            {headcount === 0 ? (
              isHr ? (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, marginTop: 6 }}>
                  <span>{t("dash.generateNote")}</span>
                  <form action={generateEmployeesAction}><Submit className="btn p">{t("emps.generate")}</Submit></form>
                </div>
              ) : (
                <><Link href="/employees/import">{t("dash.importEmployees")}</Link> {t("dash.fromExcel")}</>
              )
            ) : (
              t("dash.everyoneNormal")
            )}
          </div>
        ) : (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>{t("emps.code")}</th><th>{t("att.employee")}</th><th>{t("emp.department")}</th><th>{t("emp.in")}</th><th>{t("emp.out")}</th><th>{t("emp.worked")}</th><th>{t("pay.status")}</th></tr></thead>
            <tbody>{rows.slice(0, 12).map(({ e, d }) => (
              <tr key={e.id}>
                <td><span className="code">{e.empCode}</span></td>
                <td><Link className="row-link" href={`/employees/${e.id}`}>{personIn(lang, e, terms).name}</Link></td>
                <td>{personIn(lang, e, terms).department ?? "—"}</td>
                <td className="t">{fmtTime(d?.inTime)}</td>
                <td className="t">{fmtTime(d?.outTime)}</td>
                <td className="t">{fmtMinutes(d?.workedMinutes ?? 0)}</td>
                <td><StatusChip d={d} dayOver={dayOver} t={t} /></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {rows.length > 12 && <div className="panel-b" style={{ paddingTop: 10 }}><Link className="row-link" href={`/attendance?date=${today}`}>{t("dash.seeAll", { n: rows.length })}</Link></div>}
      </section>
    </>
  );
}

type Day = { status: string; lateMinutes: number; otMinutes: number } | undefined;

function rank(d: Day) {
  if (!d) return 2;
  return ({ MP: 0, A: 1, HD: 3 } as Record<string, number>)[d.status] ?? (d.lateMinutes > 0 ? 4 : 5);
}

function StatusChip({ d, dayOver, t }: { d: Day; dayOver: boolean; t: T }) {
  if (!d) return dayOver ? <span className="chip r">{t("common.status.A")}</span> : <span className="chip">{t("dash.notIn")}</span>;
  if (d.status === "MP") return <span className="chip o">{t("dash.missedPunch")}</span>;
  if (d.status === "A") return <span className="chip r">{t("common.status.A")}</span>;
  if (d.status === "HD") return <span className="chip y">{t("common.status.HD")}</span>;
  if (d.status === "L") return <span className="chip dk">{t("dash.leave")}</span>;
  if (d.status === "H") return <span className="chip dk">{t("common.status.H")}</span>;
  if (d.status === "WO") return <span className="chip dk">{t("common.status.WO")}</span>;
  if (d.lateMinutes > 0) return <span className="chip y">{t("att.lateMin", { n: d.lateMinutes })}</span>;
  if (d.otMinutes > 0) return <span className="chip g">{t("dash.otChip", { time: fmtMinutes(d.otMinutes) })}</span>;
  return <span className="chip g">{t("common.status.P")}</span>;
}
