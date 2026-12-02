import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { getSettingsMap } from "@/lib/settings";
import { Icon } from "@/components/Icon";
import { inr, fmtTime, fmtMinutes, fmtDate, monthName, ymd, MONTHS } from "@/lib/format";

type View = "attention" | "all" | "ot";

const STAGES = ["Punches", "Exceptions", "Run", "Finalize", "ECR & ESI", "Lock"] as const;

function greeting(d: Date) {
  const h = d.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** The month whose payroll is being worked on: last month until it is locked, then this month. */
async function workingMonth(now: Date) {
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const last = await prisma.payrollRun.findUnique({ where: { year_month: { year: prev.getFullYear(), month: prev.getMonth() + 1 } } });
  if (last && last.status === "LOCKED") return { year: now.getFullYear(), month: now.getMonth() + 1, run: await prisma.payrollRun.findUnique({ where: { year_month: { year: now.getFullYear(), month: now.getMonth() + 1 } } }) };
  return { year: prev.getFullYear(), month: prev.getMonth() + 1, run: last };
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const user = await requireUser();
  const scope = employeeScope(user);
  const { view: v } = await searchParams;
  const view: View = v === "all" || v === "ot" ? v : "attention";
  const now = new Date();
  const today = ymd(now);

  const wm = await workingMonth(now);
  const mFrom = `${wm.year}-${String(wm.month).padStart(2, "0")}-01`;
  const mTo = `${wm.year}-${String(wm.month).padStart(2, "0")}-31`;
  const monthOver = now > new Date(wm.year, wm.month, 0, 23, 59, 59);

  const [settings, employees, todayDays, openMp, openMpAll, loans, lastRun, noUan, noIp, devices, holiday, generalShift] = await Promise.all([
    getSettingsMap(),
    prisma.employee.findMany({ where: { ...scope, active: true }, orderBy: { empCode: "asc" }, include: { shift: true } }),
    prisma.attendanceDay.findMany({ where: { date: today, employee: scope } }),
    prisma.attendanceDay.count({ where: { status: "MP", date: { gte: mFrom, lte: mTo }, employee: scope } }),
    prisma.attendanceDay.count({ where: { status: "MP", date: { gte: mFrom }, employee: scope } }),
    prisma.loan.findMany({ where: { status: "OPEN", employee: scope }, select: { balance: true, employeeId: true } }),
    prisma.payrollRun.findFirst({ where: { status: { in: ["FINAL", "LOCKED"] } }, orderBy: [{ year: "desc" }, { month: "desc" }], include: { payslips: { where: { employee: scope } } } }),
    prisma.employee.count({ where: { ...scope, active: true, pfApplicable: true, OR: [{ uan: null }, { uan: "" }] } }),
    prisma.employee.count({ where: { ...scope, active: true, esiApplicable: true, OR: [{ esiIp: null }, { esiIp: "" }] } }),
    prisma.device.findMany({ where: { enabled: true }, select: { lastSeen: true } }),
    prisma.holiday.findUnique({ where: { date: today } }),
    prisma.shift.findFirst({ orderBy: { id: "asc" } }),
  ]);

  // Today
  const rec = new Map(todayDays.map((d) => [d.employeeId, d]));
  const weeklyOff = Number(settings["attendance.weeklyOff"]) === now.getDay();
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
  const total = employees.length || 1;
  const inToday = count.P + count.HD + count.MP;
  const otToday = todayDays.reduce((t, d) => t + d.otMinutes, 0);
  const otPeople = todayDays.filter((d) => d.otMinutes > 0).length;
  const loanTotal = loans.reduce((t, l) => t + l.balance, 0);
  const loanPeople = new Set(loans.map((l) => l.employeeId)).size;
  const lastSync = devices.reduce<Date | null>((m, d) => (d.lastSeen && (!m || d.lastSeen > m) ? d.lastSeen : m), null);

  // Rows for the attendance panel
  const rows = employees
    .map((e) => ({ e, d: rec.get(e.id) }))
    .filter(({ d }) => {
      if (view === "all") return true;
      if (view === "ot") return (d?.otMinutes ?? 0) > 0;
      return !d || d.status === "MP" || d.status === "A" || d.status === "HD" || d.lateMinutes > 0;
    })
    .sort((a, b) => rank(a.d) - rank(b.d));

  // Month-end stage
  const run = wm.run;
  const stage = run?.status === "LOCKED" ? 6 : run?.status === "FINAL" ? 4 : run ? 3 : !monthOver ? 0 : openMp > 0 ? 1 : 2;
  const next = new Date(wm.year, wm.month, 15);
  const stageNote = [
    lastSync ? `Synced ${fmtTime(lastSync)}` : devices.length ? "Waiting for device" : "No device on",
    openMp ? `${openMp} open` : "None open",
    monthOver ? (run ? "Draft ready" : "Ready to run") : `After ${new Date(wm.year, wm.month, 0).getDate()} ${MONTHS[wm.month - 1].slice(0, 3)}`,
    run && run.status !== "DRAFT" ? "Done" : "Slips + loans",
    `Due ${next.getDate()} ${MONTHS[next.getMonth()].slice(0, 3)}`,
    "Admin",
  ];
  const stageLine = stage >= 6 ? "Locked · nothing left to do" : `Step ${stage + 1} of 6 · ${["punches still coming in", "fix exceptions", "run payroll", "check and finalize", "download ECR and ESI files", "lock the month"][stage]}`;

  // Last payroll
  const slips = lastRun?.payslips ?? [];
  const sum = (k: "netPay" | "gross" | "pfEmployee" | "esiEmployee" | "lwfEmployee" | "loanDeduction" | "advanceDeduction") => slips.reduce((t, p) => t + p[k], 0);
  const pfMembers = slips.filter((p) => p.pfWage > 0);
  const avgPf = pfMembers.length ? pfMembers.reduce((t, p) => t + p.pfWage, 0) / pfMembers.length : 0;
  const esiMembers = slips.filter((p) => p.esiWage > 0).length;
  const pfCeil = Number(settings["pf.ceiling"] ?? 15000) || 15000;
  const esiCeil = Number(settings["esi.ceiling"] ?? 21000) || 21000;

  const pct = (n: number) => `${(n / total) * 100}%`;
  const dayNote = holiday ? ` · Holiday: ${holiday.name}` : weeklyOff ? " · Weekly off" : generalShift ? ` · ${generalShift.name} shift ${generalShift.start}–${generalShift.end}` : "";

  return (
    <>
      <div className="ph-head">
        <div><h1>{greeting(now)}, {user.name.split(" ")[0]}</h1><div className="sub">{now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}{dayNote}</div></div>
        <span className="sp" />
        <form action="/employees" style={{ position: "relative", width: 260 }}>
          <span style={{ position: "absolute", left: 11, top: 10, color: "var(--s4)" }}><Icon name="search" size={16} /></span>
          <input className="input" name="q" placeholder="Search employee or code" style={{ paddingLeft: 34 }} aria-label="Search employees" />
        </form>
        <Link className="btn" href={`/attendance?date=${today}`}>Add attendance</Link>
        <Link className="btn p" href="/payroll">Run payroll</Link>
      </div>

      <section className="temper">
        <div><h2>{MONTHS[wm.month - 1]} payroll</h2><p>{stageLine}</p></div>
        <div>
          <div className="stages">{STAGES.map((s, i) => <div key={s} className={`stg${i < stage ? " done" : i === stage ? " hot" : ""}`} />)}</div>
          <div className="lbl">{STAGES.map((s, i) => <span key={s} className={i === stage ? "hot" : ""}><b>{s}</b>{stageNote[i]}</span>)}</div>
        </div>
      </section>

      <section className="stats">
        <Link className="st dark" href={`/attendance?date=${today}`}>
          <small>Present today</small>
          <b className="n">{inToday} <span style={{ fontSize: 16, color: "#a9b8ad", fontWeight: 500 }}>/ {employees.length}</span></b>
          <div className="split">
            <i style={{ width: pct(count.P + count.HD), background: "var(--leaf)" }} />
            <i style={{ width: pct(count.MP), background: "var(--orange)" }} />
            <i style={{ width: pct(count.A), background: "#6b7a70" }} />
            <i style={{ width: pct(count.L), background: "#c7d1ca" }} />
          </div>
          <em style={{ display: "block", marginTop: 8 }}>{count.P + count.HD} in · {count.MP} missed punch · {count.A} absent · {count.L} leave{count.none ? ` · ${count.none} not in yet` : ""}</em>
        </Link>
        <Link className="st" href="/attendance/exceptions"><small>Missed punches</small><b className={`n${openMpAll ? " warn" : ""}`}>{openMpAll}</b><em>{openMpAll ? "Fix before payroll" : "None open"}</em></Link>
        <div className="st"><small>Overtime today</small><b className="n">{otToday ? fmtMinutes(otToday) : "0h"}</b><em>{otPeople} {otPeople === 1 ? "employee" : "employees"}</em></div>
        <Link className="st" href="/loans"><small>Loans outstanding</small><b className="n">{inr(loanTotal)}</b><em>{loanPeople} {loanPeople === 1 ? "employee" : "employees"}</em></Link>
      </section>

      <div className="grid-main">
        <section className="panel">
          <div className="panel-h">
            <h2>Attendance today</h2>
            <span className="m">{devices.length ? `from ${devices.length} eSSL ${devices.length === 1 ? "device" : "devices"}` : "manual entry"}</span>
            <div className="r">
              <div className="seg">
                <Link className={view === "attention" ? "on" : ""} href="/?view=attention">Needs attention</Link>
                <Link className={view === "all" ? "on" : ""} href="/?view=all">All {employees.length}</Link>
                <Link className={view === "ot" ? "on" : ""} href="/?view=ot">Overtime</Link>
              </div>
            </div>
          </div>
          {rows.length === 0 ? (
            <div className="empty"><b>{employees.length === 0 ? "No employees yet" : view === "ot" ? "No overtime today" : "Nothing needs attention"}</b>{employees.length === 0 ? <><Link href="/employees/import">Import employees</Link> from Excel to get started.</> : "Everyone punched in and out normally."}</div>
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

        <div style={{ display: "grid", gap: 14 }}>
          <section className="panel">
            <div className="panel-h"><h2>{lastRun ? `${MONTHS[lastRun.month - 1]} payroll` : "Payroll"}</h2>{lastRun && <div className="r"><a className="row-link" href={`/api/payroll/${lastRun.id}/sheet.xlsx`}>Salary sheet</a></div>}</div>
            <div className="panel-b">
              {!lastRun ? (
                <div className="muted">No month finalized yet. <Link className="row-link" href="/payroll">Run payroll</Link> once the month&apos;s attendance is clean.</div>
              ) : (
                <>
                  <div className="big n">{inr(sum("netPay"))}</div>
                  <div className="cap">Net pay for {slips.length} employees · {monthName(lastRun.year, lastRun.month)}{lastRun.finalizedAt ? ` · finalized ${fmtDate(lastRun.finalizedAt)}` : ""}</div>
                  <div className="kv"><span>Gross wages</span><b>{inr(sum("gross"))}</b></div>
                  <div className="kv"><span>PF, employee 12%</span><b>{inr(sum("pfEmployee"))}</b></div>
                  <div className="kv"><span>ESI, employee 0.75%</span><b>{inr(sum("esiEmployee"))}</b></div>
                  <div className="kv"><span>Labour Welfare Fund</span><b>{inr(sum("lwfEmployee"))}</b></div>
                  <div className="kv"><span>Loans &amp; advances</span><b>{inr(sum("loanDeduction") + sum("advanceDeduction"))}</b></div>
                  <div className="ceil">
                    <p><span>Avg PF wage vs {inr(pfCeil)} ceiling</span><b>{inr(avgPf)}</b></p>
                    <div className="meter"><i style={{ width: `${Math.min(100, (avgPf / pfCeil) * 100)}%` }} /></div>
                    <p><span>Under ESI ceiling {inr(esiCeil)}</span><b>{esiMembers} of {slips.length}</b></p>
                    <div className="meter" style={{ marginBottom: 0 }}><i style={{ width: `${slips.length ? (esiMembers / slips.length) * 100 : 0}%` }} /></div>
                  </div>
                </>
              )}
            </div>
          </section>
          {(noUan > 0 || noIp > 0) && (
            <Link href="/filings" className="notice warn" style={{ textDecoration: "none", color: "inherit" }}>
              <b>Fix before filing</b> {noUan > 0 && `${noUan} without a UAN`}{noUan > 0 && noIp > 0 && " · "}{noIp > 0 && `${noIp} without an ESI IP number`}
            </Link>
          )}
        </div>
      </div>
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
