import Link from "next/link";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { audit } from "@/lib/audit";
import { fmtDate, fmtTime } from "@/lib/format";

async function saveDevice(form: FormData) {
  "use server";
  const me = await requireAdmin();
  const id = Number(form.get("id"));
  const data = { name: String(form.get("name") ?? "").trim() || null, enabled: !!form.get("enabled") };
  await prisma.device.update({ where: { id }, data });
  await audit(me.id, "Device", id, "UPDATE", data);
  revalidatePath("/devices");
}

async function clearUnmapped(form: FormData) {
  "use server";
  const me = await requireAdmin();
  const id = Number(form.get("id"));
  await prisma.device.update({ where: { id }, data: { unmappedPins: "" } });
  await audit(me.id, "Device", id, "UPDATE", { unmappedPins: "" });
  revalidatePath("/devices");
}

function seen(d: Date | null) {
  if (!d) return { label: "Never", chip: "r" };
  const mins = (Date.now() - d.getTime()) / 60000;
  if (mins < 10) return { label: `Online · ${fmtTime(d)}`, chip: "g" };
  return { label: `${fmtDate(d)} ${fmtTime(d)}`, chip: mins < 24 * 60 ? "y" : "r" };
}

export default async function DevicesPage() {
  await requireAdmin();
  const devices = await prisma.device.findMany({ orderBy: { id: "asc" } });
  const host = (await headers()).get("host") ?? "this-pc:3000";
  const [server, port] = host.split(":");
  return (
    <>
      <div className="ph-head"><div><h1>eSSL devices</h1><div className="sub">Face machines push punches here on their own. A new machine shows up below the first time it connects, and its punches are ignored until you switch it on.</div></div></div>
      <section className="panel">
        <div className="panel-h"><h2>Machines</h2><span className="m">{devices.filter((d) => d.enabled).length} of {devices.length} receiving</span></div>
        {devices.length === 0 ? (
          <div className="empty"><b>No machine has connected yet</b>Set the cloud server on the machine as shown below, then wait a minute.</div>
        ) : (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>Serial</th><th>Name and receiving</th><th>Last seen</th><th>Unknown user IDs</th></tr></thead>
            <tbody>{devices.map((d) => {
              const s = seen(d.lastSeen);
              const pins = d.unmappedPins.split(",").filter(Boolean);
              return (
                <tr key={d.id}>
                  <td className="code">{d.serial}</td>
                  <td>
                    <form action={saveDevice} style={{ display: "flex", gap: 10, alignItems: "center" }}>
                      <input type="hidden" name="id" value={d.id} />
                      <input className="input sm" name="name" defaultValue={d.name ?? ""} placeholder="e.g. Main gate" style={{ width: 170 }} aria-label="Device name" />
                      <label className="check"><input type="checkbox" name="enabled" defaultChecked={d.enabled} /> Receive punches</label>
                      <button className="btn sm">Save</button>
                    </form>
                  </td>
                  <td><span className={`chip ${s.chip}`}>{s.label}</span></td>
                  <td>
                    {pins.length === 0 ? <span className="muted">None</span> : (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                        {pins.map((p) => <span key={p} className="chip o">{p}</span>)}
                        <form action={clearUnmapped}><input type="hidden" name="id" value={d.id} /><button className="btn sm">Clear</button></form>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </section>
      <section className="panel">
        <div className="panel-h"><h2>Connecting a machine</h2></div>
        <div className="panel-b">
          <ol style={{ margin: 0, paddingLeft: 18, lineHeight: 1.9 }}>
            <li>On the machine: <b>Menu → Comm. → Cloud Server Setting</b> (called ADMS on some models).</li>
            <li>Server address <span className="code">{server}</span>, port <span className="code">{port ?? "80"}</span>, HTTPS off, domain name off.</li>
            <li>Save and restart the machine. It appears in the list above within a minute; tick <b>Receive punches</b>.</li>
            <li>Each employee&apos;s <b>Device user ID</b> on their <Link className="row-link" href="/employees">employee page</Link> must match the user ID enrolled on the machine. IDs the machine sends that match no one are listed above.</li>
          </ol>
        </div>
      </section>
    </>
  );
}
