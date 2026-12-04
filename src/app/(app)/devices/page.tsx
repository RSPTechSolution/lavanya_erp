import os from "node:os";
import Link from "next/link";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { unknownUsers } from "@/lib/essl/device";
import { verifyLabel } from "@/lib/essl/parse";
import { recentHits } from "@/lib/essl/traffic";
import { fmtDate, fmtTime, ymd } from "@/lib/format";
import { AutoRefresh } from "@/components/AutoRefresh";
import { saveDevice, pullPunches, fetchUsers, sendEmployees, cancelQueued, linkUser, codesAsIds, removeMachine } from "./actions";

function seen(d: Date | null) {
  if (!d) return { label: "Never", chip: "r" };
  const mins = (Date.now() - d.getTime()) / 60000;
  if (mins < 2) return { label: "Online", chip: "" };
  if (mins < 10) return { label: `Seen ${fmtTime(d)}`, chip: "y" };
  return { label: `Offline · ${fmtDate(d)} ${fmtTime(d)}`, chip: "r" };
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
        <div><h1>eSSL devices</h1><div className="sub">Face and finger machines send punches here by themselves. This page refreshes every 10 seconds.</div></div>
      </div>

      <section className="panel">
        <div className="panel-h"><h2>Type this into the machine</h2><span className="m">Menu → Comm. → Cloud Server Setting (ADMS)</span></div>
        <div className="panel-b" style={{ display: "flex", gap: 28, flexWrap: "wrap", alignItems: "flex-start" }}>
          <div className="field"><label>Server address</label>
            {ips.length ? ips.map((ip) => <div key={ip} className="big n" style={{ fontSize: 26 }}>{ip}</div>) : <div className="notice warn">This PC has no network address. Connect it to the office network.</div>}
          </div>
          <div className="field"><label>Server port</label><div className="big n" style={{ fontSize: 26 }}>{port}</div></div>
          <div className="field"><label>Also set</label><div style={{ lineHeight: 1.8 }}>Enable domain name: <b>Off</b><br />HTTPS: <b>Off</b><br />Proxy: <b>Off</b></div></div>
          <div className="muted" style={{ maxWidth: 340, fontSize: 13 }}>
            {ips.length > 1 ? "This PC has more than one address. Use the one on the same network as the machine (usually starts like the machine's own IP). " : ""}
            The machine and this PC must be on the same office network, and this PC must stay on with the app running.
          </div>
        </div>
      </section>

      {devices.length === 0 ? (
        <section className="panel"><div className="empty"><b>Waiting for a machine</b>Once the address above is saved on the machine, it shows up here within a minute.</div></section>
      ) : perDevice.map(({ d, waiting, total, users, unknown, recent, commands, queued }) => {
        const s = seen(d.lastSeen);
        return (
          <section className="panel" key={d.id}>
            <div className="panel-h">
              <h2>{d.name || "New machine"}</h2>
              <span className="code">{d.serial}</span>
              <span className={`chip ${s.chip}`}>{s.label}</span>
              {!d.enabled && <span className="chip o">Not receiving yet</span>}
              {d.clockOffset != null && Math.abs(d.clockOffset) >= 3 && <span className="chip y">Machine clock {Math.abs(d.clockOffset)} min {d.clockOffset > 0 ? "fast" : "slow"}</span>}
            </div>
            <div className="panel-b" style={{ display: "grid", gap: 16 }}>
              <form action={saveDevice} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <input type="hidden" name="id" value={d.id} />
                <input className="input sm" name="name" defaultValue={d.name ?? ""} placeholder="e.g. Main gate" style={{ width: 200 }} aria-label="Machine name" />
                <label className="check"><input type="checkbox" name="enabled" defaultChecked={d.enabled} /> Receive punches from this machine</label>
                <button className="btn sm p">Save</button>
                <span className="muted" style={{ fontSize: 12.5 }}>
                  {total} punches received · {waiting} waiting · {users} users reported{d.lastPunchAt ? ` · last punch ${fmtDate(d.lastPunchAt)} ${fmtTime(d.lastPunchAt)}` : ""}
                </span>
              </form>
              {!d.enabled && <div className="notice warn">Tick <b>Receive punches</b> and Save. Punches this machine already sent are kept and will be applied.</div>}

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <form action={pullPunches} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="hidden" name="id" value={d.id} />
                  <span className="muted" style={{ fontSize: 13 }}>Send punches again since</span>
                  <input className="input sm" type="date" name="from" defaultValue={ymd(monthAgo)} style={{ width: 150 }} aria-label="From date" />
                  <button className="btn sm">Ask machine</button>
                </form>
                <form action={fetchUsers}><input type="hidden" name="id" value={d.id} /><button className="btn sm">Get user list</button></form>
                <form action={sendEmployees}><input type="hidden" name="id" value={d.id} /><button className="btn sm" title="Adds each employee's device user ID and name to the machine; then enrol their face or finger on the machine">Send employees to machine</button></form>
                {queued > 0 && <form action={cancelQueued}><input type="hidden" name="id" value={d.id} /><button className="btn sm danger">Cancel {queued} waiting</button></form>}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 16 }}>
                <div>
                  <h3 style={{ fontSize: 13.5, margin: "0 0 8px" }}>Latest punches from this machine</h3>
                  {recent.length === 0 ? <div className="muted" style={{ fontSize: 13 }}>None yet. Punch a face or finger on the machine; it appears here within seconds.</div> : (
                    <table className="tbl"><thead><tr><th>Machine time</th><th>User ID</th><th>Employee</th><th>By</th><th>Status</th></tr></thead>
                      <tbody>{recent.map((r) => {
                        const e = names.get(r.pin);
                        return (
                          <tr key={r.id}>
                            <td className="t">{r.timestamp.slice(8, 10)}/{r.timestamp.slice(5, 7)} {r.timestamp.slice(11, 16)}</td>
                            <td><span className="code">{r.pin}</span></td>
                            <td>{e ? <Link className="row-link" href={`/employees/${e.id}`}>{e.name}</Link> : <span className="muted">Not linked</span>}</td>
                            <td>{verifyLabel(r.verify) || "—"}</td>
                            <td>{r.processedAt ? <span className="chip">In attendance</span> : !d.enabled ? <span className="chip o">Waiting: machine off</span> : !e ? <span className="chip o">Waiting: link ID</span> : <span className="chip y">Waiting</span>}</td>
                          </tr>
                        );
                      })}</tbody></table>
                  )}
                </div>
                <div>
                  <h3 style={{ fontSize: 13.5, margin: "0 0 8px" }}>Commands to the machine</h3>
                  {commands.length === 0 ? <div className="muted" style={{ fontSize: 13 }}>None sent. The machine collects commands every 10 seconds or so.</div> : (
                    <table className="tbl"><tbody>{commands.map((c) => (
                      <tr key={c.id}>
                        <td style={{ whiteSpace: "normal" }}>{c.label || c.command.slice(0, 40)}</td>
                        <td><span className={`chip ${c.status === "DONE" ? "" : c.status === "FAILED" ? "r" : c.status === "SENT" ? "y" : "g"}`}>{{ QUEUED: "Waiting", SENT: "Sent", DONE: "Done", FAILED: "Failed" }[c.status] ?? c.status}{c.status === "FAILED" && c.result && c.result !== "cancelled" ? ` (${c.result})` : ""}</span></td>
                      </tr>
                    ))}</tbody></table>
                  )}
                </div>
              </div>

              {unknown.length > 0 && (
                <div>
                  <h3 style={{ fontSize: 13.5, margin: "0 0 4px" }}>User IDs on the machine that match no employee</h3>
                  <p className="muted" style={{ margin: "0 0 8px", fontSize: 13 }}>Pick who each one is. Their punches are kept and go into attendance as soon as you link them. Linking someone who already has an ID replaces it.</p>
                  <table className="tbl"><thead><tr><th>User ID</th><th>Name on machine</th><th>Punches waiting</th><th>Link to employee</th></tr></thead>
                    <tbody>{unknown.map((u) => (
                      <tr key={u.pin}>
                        <td><span className="code">{u.pin}</span></td>
                        <td>{u.name || <span className="muted">—</span>}</td>
                        <td className="t">{u.waiting}{u.last ? <span className="muted"> · last {u.last.slice(8, 10)}/{u.last.slice(5, 7)} {u.last.slice(11, 16)}</span> : ""}</td>
                        <td>
                          {allEmployees.length === 0 ? <span className="muted">No active employees</span> : (
                            <form action={linkUser} style={{ display: "flex", gap: 8 }}>
                              <input type="hidden" name="pin" value={u.pin} />
                              <select className="select" name="employeeId" style={{ height: 30, width: 240 }} aria-label={`Employee for user ID ${u.pin}`} defaultValue={allEmployees.find((e) => (u.name && e.name.toLowerCase() === u.name.toLowerCase()) || e.empCode === u.pin)?.id ?? ""}>
                                <option value="">Choose employee…</option>
                                {allEmployees.map((e) => <option key={e.id} value={e.id}>{e.empCode} · {e.name}{e.deviceUserId ? ` (now ID ${e.deviceUserId})` : ""}</option>)}
                              </select>
                              <button className="btn sm">Link</button>
                            </form>
                          )}
                        </td>
                      </tr>
                    ))}</tbody></table>
                </div>
              )}
              {d.info && <div className="muted" style={{ fontSize: 12 }}>Machine reports: {d.info}</div>}
              <details>
                <summary className="muted" style={{ fontSize: 12.5, cursor: "pointer" }}>Remove this machine</summary>
                <form action={removeMachine} style={{ display: "flex", gap: 14, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
                  <input type="hidden" name="id" value={d.id} />
                  <label className="check"><input type="checkbox" name="punches" /> Also delete the punches it sent (use for a test machine)</label>
                  <label className="check"><input type="checkbox" name="sure" required /> I&apos;m sure</label>
                  <button className="btn sm danger">Remove machine</button>
                </form>
              </details>
            </div>
          </section>
        );
      })}

      <section className="panel">
        <div className="panel-h"><h2>Device user IDs</h2><span className="m">{noIdCount ? `${noIdCount} active employees have no device user ID` : "Every active employee has a device user ID"}</span>
          {noIdCount > 0 && <div className="r"><form action={codesAsIds}><button className="btn sm">Use employee code as device ID for them</button></form></div>}
        </div>
        <div className="panel-b muted" style={{ fontSize: 13 }}>The user ID a person is enrolled under on the machine must equal the <b>Device user ID</b> on their employee page. Simplest: use the employee code on both.</div>
      </section>

      <section className="panel">
        <div className="panel-h"><h2>What the machines sent</h2><span className="m">last {hits.length} requests since the app started · for troubleshooting</span></div>
        {hits.length === 0 ? <div className="empty"><b>Nothing yet</b>If a machine is set up but nothing appears here, it cannot reach this PC: check the address, port and the Windows firewall.</div> : (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>Time</th><th>Machine</th><th>Request</th><th>Lines</th><th>Our answer</th></tr></thead>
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
