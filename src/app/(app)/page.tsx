import Link from "next/link";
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
import { inr, fmtTime, fmtMinutes, MONTHS, ymd } from "@/lib/format";

type View = "attention" | "all" | "ot";

const STAGES = ["Punches", "Exceptions", "Run", "Finalize", "ECR & ESI", "Lock"] as const;

function greeting(d: Date) {
  const h = d.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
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
  const isHr = user.role === "HR";
  const scope = employeeScope(user);
  const { view: v } = await searchParams;
  const view: View = v === "all" || v === "ot" ? v : "attention";
  const now = new Date();
  const today = ymd(now);

  const wm = await workingMonth(now, isHr);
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
          prisma.hrEmployee.findMany({ where: { active: true }, orderBy: { empCode: "asc" }, include: { shift: true } }),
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
          gateFeed(user, now),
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
        prisma.employee.findMany({ where: { ...scope, active: true }, orderBy: { empCode: "asc" }, include: { shift: true } }),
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
        gateFeed(user, now),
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
    lastSync ? `Synced ${fmtTime(lastSync)}` : devices.length ? "Waiting for device" : "No device on",
    openMp ? `${openMp} open` : "None open",
    monthOver ? (run ? "Draft ready" : "Ready to run") : `After ${mEnd.getDate()} ${mName.slice(0, 3)}`,
    run && run.status !== "DRAFT" ? "Done" : "Slips + loans",
    `Due ${filing.due.getDate()} ${MONTHS[filing.due.getMonth()].slice(0, 3)}`,
    "Admin",
  ];
  const stageLine = stage >= 6 ? "Locked · nothing left to do" : `Step ${stage + 1} of 6 · ${["punches still coming in", "fix exceptions", "run payroll", "check and finalize", "download ECR and ESI files", "lock the month"][stage]}`;
  const nudge = openMpAll
    ? <>{openMpAll === 1 ? "One missed punch is" : `${openMpAll} missed punches are`} all that stand between you and {mName}&apos;s payroll.</>
    : [`Punches for ${mName} are still coming in.`, `${mName} has no open exceptions.`, `${mName} is ready for payroll.`, `${mName}'s payroll is a draft, ready to check and finalize.`, `${mName} is final. Download the ECR and ESI files next.`, `${mName} is filed. Lock the month when you're done.`, `${mName} is locked. Nothing left to do.`][stage];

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

  // Departments on the floor today
  const deptMap = new Map<string, { n: number; s: number }>();
  for (const e of employees) {
    const k = e.department?.trim() || "Other";
    const x = deptMap.get(k) ?? { n: 0, s: 0 };
    x.s++;
    const d = rec.get(e.id);
    if (d && (d.status === "P" || d.status === "HD" || d.status === "MP")) x.n++;
    deptMap.set(k, x);
  }
  const depts = [...deptMap.entries()].sort((a, b) => b[1].s - a[1].s).slice(0, 7);

  const dayNote = holiday ? ` · Holiday: ${holiday.name}` : weeklyOff ? " · Weekly off" : generalShift ? ` · ${generalShift.name} shift ${generalShift.start}–${generalShift.end}` : "";
  const firstName = user.name.split(" ")[0];

  return (
    <>
      <section className="card dash-hero">
        <Embers />
        <div className="bands" aria-hidden="true"><i className="a" /><i className="b" /><i className="c" /></div>
        <div className="hello">
          <small>{now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}{dayNote}</small>
          <h1>{greeting(now)}, {firstName}</h1>
          <p>
            {holiday || weeklyOff ? <>Today is {holiday ? holiday.name : "the weekly off"}. </> : <><b>{inToday} of {headcount}</b> {inToday === 1 ? "is" : "are"} in today{count.none ? `, ${count.none} not in yet` : ""}. </>}
            {nudge}
          </p>
          <div className="actions">
            {isHr && headcount === 0 && <form action={generateEmployeesAction}><button className="btn p">Generate Employee</button></form>}
            {openMpAll > 0 && <Link className="btn p" href="/attendance/exceptions">Fix {openMpAll} missed {openMpAll === 1 ? "punch" : "punches"}</Link>}
            <Link className={`btn${openMpAll || (isHr && headcount === 0) ? "" : " p"}`} href="/payroll">Run payroll</Link>
            <Link className="btn" href={`/attendance?date=${today}`}>Add attendance</Link>
            <form action="/employees" style={{ position: "relative", width: 230 }}>
              <span style={{ position: "absolute", left: 11, top: 11, color: "var(--s4)" }}><Icon name="search" size={16} /></span>
              <input className="input" name="q" placeholder="Search employee or code" style={{ paddingLeft: 34, height: 38 }} aria-label="Search employees" />
            </form>
          </div>
        </div>
        <Gauge inCount={count.P + count.HD} missed={count.MP} total={headcount} />
      </section>

      <section className="kpis">
        <Link className="card kpi" href={`/attendance/monthly`}>
          <small><i><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#8fd14f" strokeWidth="1.8"><path d="M5 12l4 4 10-10" /></svg></i>Attendance this week</small>
          <b className="n">{rate == null ? "—" : `${rate.toFixed(1)}%`}</b>
          <em className={rateDelta == null ? "" : rateDelta >= 0 ? "up" : "dn"}>{rateDelta == null ? "of staff present each day" : `${rateDelta >= 0 ? "▲" : "▼"} ${Math.abs(rateDelta).toFixed(1)} pts vs last week`}</em>
          {presentSpark && <svg className="spark" viewBox="0 0 110 42" aria-hidden="true"><path className="draw" stroke="#8fd14f" d={presentSpark} pathLength={1} style={{ ["--len" as string]: 1, ["--d" as string]: ".5s" }} /></svg>}
        </Link>
        <Link className="card kpi" href="/attendance/exceptions">
          <small><i><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#ff7a2e" strokeWidth="1.8"><path d="M12 8v5M12 16.5v.5M10.3 3.9L2.6 17.5A2 2 0 004.3 20.5h15.4a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" /></svg></i>Missed punches</small>
          <b className="n" style={openMpAll ? { color: "var(--or)" } : undefined}><CountUp to={openMpAll} /></b>
          <em className={openMpAll ? "dn" : ""}>{openMpAll ? "Fix before payroll" : "None open"}</em>
          <svg className="spark" viewBox="0 0 110 42" aria-hidden="true"><g className="fadein" style={{ ["--d" as string]: ".6s" }} fill="#ff7a2e">
            {mpBars.map((n, i) => { const h = Math.max(3, (n / mpMax) * 40); return <rect key={i} x={2 + i * 16} y={42 - h} width={10} height={h} rx={3} opacity={i === mpBars.length - 1 ? 1 : 0.35} />; })}
          </g></svg>
        </Link>
        <Link className="card kpi" href={`/?view=ot`}>
          <small><i><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#f5b14a" strokeWidth="1.8"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg></i>Overtime today</small>
          <b className="n">{otToday ? fmtMinutes(otToday) : "0h"}</b>
          <em>{otPeople} {otPeople === 1 ? "employee" : "employees"}</em>
          {otSpark && <svg className="spark" viewBox="0 0 110 42" aria-hidden="true"><path className="draw" stroke="#f5b14a" d={otSpark} pathLength={1} style={{ ["--len" as string]: 1, ["--d" as string]: ".6s" }} /></svg>}
        </Link>
        <Link className="card kpi" href="/loans">
          <small><i><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#d0566a" strokeWidth="1.8"><path d="M4 7h16v10H4zM12 10v4" /></svg></i>Loans outstanding</small>
          <b className="n">{inr(loanTotal)}</b>
          <em>{loanPeople} {loanPeople === 1 ? "employee" : "employees"}{loanEmi ? ` · ${inr(loanEmi)} due a month` : ""}</em>
          {loanSpark && <svg className="spark" viewBox="0 0 110 42" aria-hidden="true"><path className="draw" stroke="#d0566a" d={loanSpark} pathLength={1} style={{ ["--len" as string]: 1, ["--d" as string]: ".7s" }} /></svg>}
        </Link>
      </section>

      <section className="temper">
        <div><h2>{mName} payroll</h2><p>{stageLine}</p></div>
        <div>
          <div className="stages">{STAGES.map((s, i) => <div key={s} className={`stg${i < stage ? " done" : i === stage ? " hot" : ""}`} />)}</div>
          <div className="lbl">{STAGES.map((s, i) => <span key={s} className={i === stage ? "hot" : ""}><b>{s}</b>{stageNote[i]}</span>)}</div>
        </div>
      </section>

      <section className="dash-row">
        <div className="card ch"><MonthChart points={monthSeries} headcount={headcount} monthLabel={mName} /></div>
        <div className="card ch">
          <h3>{lastRun ? `Where ${MONTHS[lastRun.month - 1]}'s pay went` : "Where the pay goes"} <span>{flow ? `gross ${inr(flow.gross)}` : ""}</span>
            {lastRun && <a className="row-link" style={{ marginLeft: "auto", fontSize: 12.5 }} href={`/api/payroll/${lastRun.id}/sheet.xlsx`}>Salary sheet</a>}
          </h3>
          {flow && flow.gross > 0 ? <PayFlow gross={flow.gross} parts={flow.parts} /> : (
            <div className="empty" style={{ margin: "auto" }}><b>No month finalized yet</b><Link href="/payroll">Run payroll</Link> once the month&apos;s attendance is clean.</div>
          )}
        </div>
      </section>

      <section className="dash-bot">
        <div className="card mini">
          <h4>On the floor by department <span>in / strength</span></h4>
          {depts.length === 0 ? <div className="muted">No employees yet.</div> : depts.map(([n, x], i) => (
            <div className="dept" key={n}><span title={n}>{n}</span><div className="bar"><i style={{ width: `${(x.n / x.s) * 100}%`, ["--d" as string]: `${0.6 + i * 0.07}s` }} /></div><b className="n">{x.n}/{x.s}</b></div>
          ))}
        </div>
        <div className="card mini"><GateFeed initial={feed} /></div>
        <div className="card mini">
          <h4>Next filing <span>EPFO + ESIC · {mName}</span></h4>
          <div className="due">
            <DueRing daysLeft={filing.daysLeft} fill={filing.fill} />
            <ul>
              <li><b>{filing.daysLeft === 1 ? "1 day" : `${filing.daysLeft} days`}</b> left to file</li>
              <li>PF ECR · <b>{wmSlips.length ? inr(ecr) : "after payroll"}</b></li>
              <li>ESI · <b>{wmSlips.length ? inr(esi) : "after payroll"}</b></li>
              <li>Due <b>{filing.due.getDate()} {MONTHS[filing.due.getMonth()]}</b></li>
            </ul>
          </div>
          {(noUan > 0 || noIp > 0) && (
            <Link href="/filings" className="notice warn" style={{ display: "block", marginTop: 12, textDecoration: "none", padding: "8px 12px", fontSize: 12.5 }}>
              <b>Fix first:</b> {noUan > 0 && `${noUan} without a UAN`}{noUan > 0 && noIp > 0 && " · "}{noIp > 0 && `${noIp} without an ESI IP`}
            </Link>
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-h">
          <h2>Attendance today</h2>
          <span className="m">{devices.length ? `from ${devices.length} eSSL ${devices.length === 1 ? "device" : "devices"}` : "manual entry"}</span>
          <div className="r">
            <div className="seg">
              <Link className={view === "attention" ? "on" : ""} href="/?view=attention">Needs attention</Link>
              <Link className={view === "all" ? "on" : ""} href="/?view=all">All {headcount}</Link>
              <Link className={view === "ot" ? "on" : ""} href="/?view=ot">Overtime</Link>
            </div>
          </div>
        </div>
        {rows.length === 0 ? (
          <div className="empty">
            <b>{headcount === 0 ? (isHr ? "No HR employees generated yet" : "No employees yet") : view === "ot" ? "No overtime today" : "Nothing needs attention"}</b>
            {headcount === 0 ? (
              isHr ? (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, marginTop: 6 }}>
                  <span>Generate PF/ESI employees from the main table to manage them separately.</span>
                  <form action={generateEmployeesAction}><button className="btn p">Generate Employee</button></form>
                </div>
              ) : (
                <><Link href="/employees/import">Import employees</Link> from Excel to get started.</>
              )
            ) : (
              "Everyone punched in and out normally."
            )}
          </div>
        ) : (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>Code</th><th>Employee</th><th>Department</th><th>In</th><th>Out</th><th>Worked</th><th>Status</th></tr></thead>
            <tbody>{rows.slice(0, 12).map(({ e, d }) => (
              <tr key={e.id}>
                <td><span className="code">{e.empCode}</span></td>
                <td><Link className="row-link" href={`/employees/${e.id}`}>{e.name}</Link></td>
                <td>{e.department ?? "—"}</td>
                <td className="t">{fmtTime(d?.inTime)}</td>
                <td className="t">{fmtTime(d?.outTime)}</td>
                <td className="t">{fmtMinutes(d?.workedMinutes ?? 0)}</td>
                <td><StatusChip d={d} dayOver={dayOver} /></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {rows.length > 12 && <div className="panel-b" style={{ paddingTop: 10 }}><Link className="row-link" href={`/attendance?date=${today}`}>See all {rows.length} in the daily register</Link></div>}
      </section>
    </>
  );
}

type Day = { status: string; lateMinutes: number; otMinutes: number } | undefined;

function rank(d: Day) {
  if (!d) return 2;
  return ({ MP: 0, A: 1, HD: 3 } as Record<string, number>)[d.status] ?? (d.lateMinutes > 0 ? 4 : 5);
}

function StatusChip({ d, dayOver }: { d: Day; dayOver: boolean }) {
  if (!d) return dayOver ? <span className="chip r">Absent</span> : <span className="chip">Not in yet</span>;
  if (d.status === "MP") return <span className="chip o">Missed punch</span>;
  if (d.status === "A") return <span className="chip r">Absent</span>;
  if (d.status === "HD") return <span className="chip y">Half day</span>;
  if (d.status === "L") return <span className="chip dk">Leave</span>;
  if (d.status === "H") return <span className="chip dk">Holiday</span>;
  if (d.status === "WO") return <span className="chip dk">Weekly off</span>;
  if (d.lateMinutes > 0) return <span className="chip y">Late {d.lateMinutes} min</span>;
  if (d.otMinutes > 0) return <span className="chip g">OT {fmtMinutes(d.otMinutes)}</span>;
  return <span className="chip g">Present</span>;
}
