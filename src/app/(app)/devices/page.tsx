import os from "node:os";
import Link from "next/link";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { unknownUsers } from "@/lib/essl/device";
import { verifyLabel } from "@/lib/essl/parse";
import { recentHits } from "@/lib/essl/traffic";
import { fmtTime, ymd } from "@/lib/format";
import { AutoRefresh } from "@/components/AutoRefresh";
import { saveDevice, pullPunches, fetchUsers, sendEmployees, cancelQueued, linkUser, codesAsIds, removeMachine } from "./actions";
import { getT, type T } from "@/i18n/server";
import { dateIn, viaIn } from "@/i18n";
import type { Lang } from "@/i18n/langs";

/** Words as the machine's own menu prints them; they stay English in every language. */
const MENU_PATH = "Menu → Comm. → Cloud Server Setting (ADMS)";
const DOMAIN_SETTING = "Enable domain name";

function seen(d: Date | null, t: T, lang: Lang) {
  if (!d) return { label: t("dev.never"), chip: "r" };
  const mins = (Date.now() - d.getTime()) / 60000;
  if (mins < 2) return { label: t("dev.online"), chip: "" };
  if (mins < 10) return { label: t("dev.seen", { time: fmtTime(d) }), chip: "y" };
  return { label: t("dev.offline", { when: `${dateIn(lang, d)} ${fmtTime(d)}` }), chip: "r" };
}

/** This PC's addresses on the office network: what to type into the machine. */
function lanAddresses(): string[] {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((a): a is os.NetworkInterfaceInfo => !!a && a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254."))
    .map((a) => a.address);
}

export default async function DevicesPage() {
  await requireAdmin();
  const { lang, t } = await getT();
  const fmtDate = (d: Date) => dateIn(lang, d);
  const host = (await headers()).get("host") ?? "";
  const port = host.includes(":") ? host.split(":").pop()! : process.env.PORT ?? "3000";
  const ips = lanAddresses();
  const [devices, allEmployees, noIdCount] = await Promise.all([
    prisma.device.findMany({ orderBy: { id: "asc" } }),
    prisma.employee.findMany({ where: { active: true }, orderBy: { empCode: "asc" }, select: { id: true, empCode: true, name: true, deviceUserId: true } }),
    prisma.employee.count({ where: { active: true, OR: [{ deviceUserId: null }, { deviceUserId: "" }] } }),
  ]);
  const perDevice = await Promise.all(devices.map(async (d) => {
    const [waiting, total, users, unknown, recent, commands] = await Promise.all([
      prisma.deviceLog.count({ where: { serial: d.serial, processedAt: null } }),
      prisma.deviceLog.count({ where: { serial: d.serial } }),
      prisma.deviceUser.count({ where: { serial: d.serial } }),
      unknownUsers(d.serial, 30),
      prisma.deviceLog.findMany({ where: { serial: d.serial }, orderBy: { id: "desc" }, take: 8 }),
      prisma.deviceCommand.findMany({ where: { serial: d.serial }, orderBy: { id: "desc" }, take: 6 }),
    ]);
    const queued = await prisma.deviceCommand.count({ where: { serial: d.serial, status: { in: ["QUEUED", "SENT"] } } });
    return { d, waiting, total, users, unknown, recent, commands, queued };
  }));
  const pins = [...new Set(perDevice.flatMap((x) => x.recent.map((r) => r.pin)))];
  const names = new Map((await prisma.employee.findMany({ where: { deviceUserId: { in: pins } }, select: { deviceUserId: true, name: true, id: true } })).map((e) => [e.deviceUserId!, e]));
  const hits = recentHits();
  const monthAgo = new Date(); monthAgo.setDate(monthAgo.getDate() - 30);

  return (
    <>
      <AutoRefresh seconds={10} />
      <div className="ph-head">
        <div><h1>{t("nav.devices")}</h1><div className="sub">{t("dev.sub")}</div></div>
      </div>

      <section className="panel">
        <div className="panel-h"><h2>{t("dev.typeThis")}</h2><span className="m">{MENU_PATH}</span></div>
        <div className="panel-b" style={{ display: "flex", gap: 28, flexWrap: "wrap", alignItems: "flex-start" }}>
          <div className="field"><label>{t("dev.serverAddress")}</label>
            {ips.length ? ips.map((ip) => <div key={ip} className="big n" style={{ fontSize: 26 }}>{ip}</div>) : <div className="notice warn">{t("dev.noAddress")}</div>}
          </div>
          <div className="field"><label>{t("dev.serverPort")}</label><div className="big n" style={{ fontSize: 26 }}>{port}</div></div>
          <div className="field"><label>{t("dev.alsoSet")}</label><div style={{ lineHeight: 1.8 }}>{DOMAIN_SETTING}: <b>{t("dev.off")}</b><br />HTTPS: <b>{t("dev.off")}</b><br />Proxy: <b>{t("dev.off")}</b></div></div>
          <div className="muted" style={{ maxWidth: 340, fontSize: 13 }}>
            {ips.length > 1 ? `${t("dev.manyAddresses")} ` : ""}
            {t("dev.sameNetwork")}
          </div>
        </div>
      </section>

      {devices.length === 0 ? (
        <section className="panel"><div className="empty"><b>{t("dev.waiting")}</b>{t("dev.waitingNote")}</div></section>
      ) : perDevice.map(({ d, waiting, total, users, unknown, recent, commands, queued }) => {
        const s = seen(d.lastSeen, t, lang);
        return (
          <section className="panel" key={d.id}>
            <div className="panel-h">
              <h2>{d.name || t("dev.newMachine")}</h2>
              <span className="code">{d.serial}</span>
              <span className={`chip ${s.chip}`}>{s.label}</span>
              {!d.enabled && <span className="chip o">{t("dev.notReceiving")}</span>}
              {d.clockOffset != null && Math.abs(d.clockOffset) >= 3 && <span className="chip y">{t(d.clockOffset > 0 ? "dev.clockFast" : "dev.clockSlow", { n: Math.abs(d.clockOffset) })}</span>}
            </div>
            <div className="panel-b" style={{ display: "grid", gap: 16 }}>
              <form action={saveDevice} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <input type="hidden" name="id" value={d.id} />
                <input className="input sm" name="name" defaultValue={d.name ?? ""} placeholder={t("dev.nameExample")} style={{ width: 200 }} aria-label={t("dev.machineName")} />
                <label className="check"><input type="checkbox" name="enabled" defaultChecked={d.enabled} /> {t("dev.receive")}</label>
                <button className="btn sm p">{t("common.save")}</button>
                <span className="muted" style={{ fontSize: 12.5 }}>
                  {t("dev.counts", { total, waiting, users })}{d.lastPunchAt ? ` · ${t("dev.lastPunch", { when: `${fmtDate(d.lastPunchAt)} ${fmtTime(d.lastPunchAt)}` })}` : ""}
                </span>
              </form>
              {!d.enabled && <div className="notice warn">{t("dev.tickReceive")}</div>}

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <form action={pullPunches} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="hidden" name="id" value={d.id} />
                  <span className="muted" style={{ fontSize: 13 }}>{t("dev.sendAgain")}</span>
                  <input className="input sm" type="date" name="from" defaultValue={ymd(monthAgo)} style={{ width: 150 }} aria-label={t("dev.fromDate")} />
                  <button className="btn sm">{t("dev.ask")}</button>
                </form>
                <form action={fetchUsers}><input type="hidden" name="id" value={d.id} /><button className="btn sm">{t("dev.getUsers")}</button></form>
                <form action={sendEmployees}><input type="hidden" name="id" value={d.id} /><button className="btn sm" title={t("dev.sendTitle")}>{t("dev.send")}</button></form>
                {queued > 0 && <form action={cancelQueued}><input type="hidden" name="id" value={d.id} /><button className="btn sm danger">{t("dev.cancelWaiting", { n: queued })}</button></form>}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 16 }}>
                <div>
                  <h3 style={{ fontSize: 13.5, margin: "0 0 8px" }}>{t("dev.latest")}</h3>
                  {recent.length === 0 ? <div className="muted" style={{ fontSize: 13 }}>{t("dev.noneYet")}</div> : (
                    <table className="tbl"><thead><tr><th>{t("dev.machineTime")}</th><th>{t("dev.userId")}</th><th>{t("att.employee")}</th><th>{t("dev.by")}</th><th>{t("users.status")}</th></tr></thead>
                      <tbody>{recent.map((r) => {
                        const e = names.get(r.pin);
                        return (
                          <tr key={r.id}>
                            <td className="t">{r.timestamp.slice(8, 10)}/{r.timestamp.slice(5, 7)} {r.timestamp.slice(11, 16)}</td>
                            <td><span className="code">{r.pin}</span></td>
                            <td>{e ? <Link className="row-link" href={`/employees/${e.id}`}>{e.name}</Link> : <span className="muted">{t("dev.notLinked")}</span>}</td>
                            <td>{viaIn(lang, verifyLabel(r.verify)) || "—"}</td>
                            <td>{r.processedAt ? <span className="chip">{t("dev.inAttendance")}</span> : !d.enabled ? <span className="chip o">{t("dev.waitMachineOff")}</span> : !e ? <span className="chip o">{t("dev.waitLink")}</span> : <span className="chip y">{t("dev.waitingShort")}</span>}</td>
                          </tr>
                        );
                      })}</tbody></table>
                  )}
                </div>
                <div>
                  <h3 style={{ fontSize: 13.5, margin: "0 0 8px" }}>{t("dev.commands")}</h3>
                  {commands.length === 0 ? <div className="muted" style={{ fontSize: 13 }}>{t("dev.noCommands")}</div> : (
                    <table className="tbl"><tbody>{commands.map((c) => (
                      <tr key={c.id}>
                        <td style={{ whiteSpace: "normal" }}>{c.label || c.command.slice(0, 40)}</td>
                        <td><span className={`chip ${c.status === "DONE" ? "" : c.status === "FAILED" ? "r" : c.status === "SENT" ? "y" : "g"}`}>{{ QUEUED: t("dev.cmdQueued"), SENT: t("dev.cmdSent"), DONE: t("dev.cmdDone"), FAILED: t("dev.cmdFailed") }[c.status] ?? c.status}{c.status === "FAILED" && c.result && c.result !== "cancelled" ? ` (${c.result})` : ""}</span></td>
                      </tr>
                    ))}</tbody></table>
                  )}
                </div>
              </div>

              {unknown.length > 0 && (
                <div>
                  <h3 style={{ fontSize: 13.5, margin: "0 0 4px" }}>{t("dev.unknownTitle")}</h3>
                  <p className="muted" style={{ margin: "0 0 8px", fontSize: 13 }}>{t("dev.unknownNote")}</p>
                  <table className="tbl"><thead><tr><th>{t("dev.userId")}</th><th>{t("dev.nameOnMachine")}</th><th>{t("dev.punchesWaiting")}</th><th>{t("dev.linkTo")}</th></tr></thead>
                    <tbody>{unknown.map((u) => (
                      <tr key={u.pin}>
                        <td><span className="code">{u.pin}</span></td>
                        <td>{u.name || <span className="muted">—</span>}</td>
                        <td className="t">{u.waiting}{u.last ? <span className="muted"> · {t("dev.last")} {u.last.slice(8, 10)}/{u.last.slice(5, 7)} {u.last.slice(11, 16)}</span> : ""}</td>
                        <td>
                          {allEmployees.length === 0 ? <span className="muted">{t("att.noActive")}</span> : (
                            <form action={linkUser} style={{ display: "flex", gap: 8 }}>
                              <input type="hidden" name="pin" value={u.pin} />
                              <select className="select" name="employeeId" style={{ height: 30, width: 240 }} aria-label={t("dev.employeeFor", { pin: u.pin })} defaultValue={allEmployees.find((e) => (u.name && e.name.toLowerCase() === u.name.toLowerCase()) || e.empCode === u.pin)?.id ?? ""}>
                                <option value="">{t("dev.chooseEmployee")}</option>
                                {allEmployees.map((e) => <option key={e.id} value={e.id}>{e.empCode} · {e.name}{e.deviceUserId ? ` (${t("dev.nowId", { id: e.deviceUserId })})` : ""}</option>)}
                              </select>
                              <button className="btn sm">{t("dev.link")}</button>
                            </form>
                          )}
                        </td>
                      </tr>
                    ))}</tbody></table>
                </div>
              )}
              {d.info && <div className="muted" style={{ fontSize: 12 }}>{t("dev.reports", { info: d.info })}</div>}
              <details>
                <summary className="muted" style={{ fontSize: 12.5, cursor: "pointer" }}>{t("dev.removeSummary")}</summary>
                <form action={removeMachine} style={{ display: "flex", gap: 14, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
                  <input type="hidden" name="id" value={d.id} />
                  <label className="check"><input type="checkbox" name="punches" /> {t("dev.alsoDelete")}</label>
                  <label className="check"><input type="checkbox" name="sure" required /> {t("dev.sure")}</label>
                  <button className="btn sm danger">{t("dev.remove")}</button>
                </form>
              </details>
            </div>
          </section>
        );
      })}

      <section className="panel">
        <div className="panel-h"><h2>{t("dev.ids")}</h2><span className="m">{noIdCount ? t("dev.noIdCount", { n: noIdCount }) : t("dev.allHaveId")}</span>
          {noIdCount > 0 && <div className="r"><form action={codesAsIds}><button className="btn sm">{t("dev.useCodes")}</button></form></div>}
        </div>
        <div className="panel-b muted" style={{ fontSize: 13 }}>{t("dev.idsNote")}</div>
      </section>

      <section className="panel">
        <div className="panel-h"><h2>{t("dev.sentTitle")}</h2><span className="m">{t("dev.sentNote", { n: hits.length })}</span></div>
        {hits.length === 0 ? <div className="empty"><b>{t("dev.nothingYet")}</b>{t("dev.cannotReach")}</div> : (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>{t("dev.time")}</th><th>{t("dev.machine")}</th><th>{t("dev.request")}</th><th>{t("dev.lines")}</th><th>{t("dev.answer")}</th></tr></thead>
            <tbody>{hits.map((h, i) => (
              <tr key={i}>
                <td className="t">{fmtTime(h.at)}:{String(new Date(h.at).getSeconds()).padStart(2, "0")}</td>
                <td><span className="code">{h.serial || "—"}</span></td>
                <td>{h.method} {h.path}{h.table ? ` · ${h.table}` : ""}</td>
                <td className="t">{h.lines || ""}</td>
                <td style={{ whiteSpace: "normal" }}>{h.reply}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
