import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { audit } from "@/lib/audit";
import { fmtDate } from "@/lib/format";
import { recalcShift } from "@/lib/attendance/recalc-shift";

async function saveShift(form: FormData) {
  "use server";
  const me = await requireAdmin();
  const id = form.get("id") ? Number(form.get("id")) : null;
  const data = {
    name: String(form.get("name")).trim(),
    start: String(form.get("start")),
    end: String(form.get("end")),
    fullDayHours: Number(form.get("fullDayHours")),
    halfDayHours: Number(form.get("halfDayHours")),
    graceMinutes: Number(form.get("graceMinutes")),
    otAllowed: !!form.get("otAllowed"),
    otAfterHours: Number(form.get("otAfterHours")),
    breakMinutes: Math.max(0, Math.round(Number(form.get("breakMinutes")) || 0)),
  };
  if (!data.name || !/^\d{2}:\d{2}$/.test(data.start) || !/^\d{2}:\d{2}$/.test(data.end)) return;
  const s = id ? await prisma.shift.update({ where: { id }, data }) : await prisma.shift.create({ data });
  await audit(me.id, "Shift", s.id, id ? "UPDATE" : "CREATE", data);
  if (id) {
    // New times, break or OT rules apply to last month and this one too, so hours and pay agree; locked months stay as paid.
    const now = new Date();
    const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    await recalcShift(s.id, ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)), ymd(now));
    revalidatePath("/attendance");
  }
  revalidatePath("/shifts");
}

async function addHoliday(form: FormData) {
  "use server";
  const me = await requireAdmin();
  const date = String(form.get("date"));
  const name = String(form.get("name")).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !name) return;
  const h = await prisma.holiday.upsert({ where: { date }, create: { date, name }, update: { name } });
  await audit(me.id, "Holiday", h.id, "CREATE", { date, name });
  revalidatePath("/shifts");
}

async function removeHoliday(form: FormData) {
  "use server";
  const me = await requireAdmin();
  const id = Number(form.get("id"));
  await prisma.holiday.delete({ where: { id } });
  await audit(me.id, "Holiday", id, "DELETE", {});
  revalidatePath("/shifts");
}

export default async function ShiftsPage() {
  await requireAdmin();
  const [shifts, holidays] = await Promise.all([prisma.shift.findMany({ orderBy: { id: "asc" } }), prisma.holiday.findMany({ orderBy: { date: "asc" } })]);
  const row = (s?: (typeof shifts)[number]) => (
    <form action={saveShift} key={s?.id ?? "new"} style={{ display: "grid", gridTemplateColumns: "1.3fr repeat(7, 1fr) 0.9fr auto", gap: 10, alignItems: "end", padding: "12px 0", borderTop: "1px solid var(--s1)" }}>
      {s && <input type="hidden" name="id" value={s.id} />}
      <div className="field"><label>Name</label><input className="input sm" name="name" defaultValue={s?.name ?? ""} placeholder="e.g. Night" required /></div>
      <div className="field"><label>Starts</label><input className="input sm" type="time" name="start" defaultValue={s?.start ?? "09:00"} required /></div>
      <div className="field"><label>Ends</label><input className="input sm" type="time" name="end" defaultValue={s?.end ?? "17:00"} required /></div>
      <div className="field"><label>Full day (h)</label><input className="input sm" type="number" step="0.5" name="fullDayHours" defaultValue={s?.fullDayHours ?? 8} /></div>
      <div className="field"><label>Half day (h)</label><input className="input sm" type="number" step="0.5" name="halfDayHours" defaultValue={s?.halfDayHours ?? 4} /></div>
      <div className="field"><label>Grace (min)</label><input className="input sm" type="number" name="graceMinutes" defaultValue={s?.graceMinutes ?? 15} /></div>
      <div className="field"><label>Break (min)</label><input className="input sm" type="number" min="0" step="5" name="breakMinutes" defaultValue={s?.breakMinutes ?? 30} title="Unpaid break taken out of each day's hours once someone has been in more than 5 hours" /></div>
      <div className="field"><label>OT after (h)</label><input className="input sm" type="number" step="0.5" name="otAfterHours" defaultValue={s?.otAfterHours ?? 8} /></div>
      <label className="check" style={{ paddingBottom: 7 }}><input type="checkbox" name="otAllowed" defaultChecked={s?.otAllowed ?? false} /> Pay OT</label>
      <button className={s ? "btn sm" : "btn sm p"}>{s ? "Save" : "Add shift"}</button>
    </form>
  );
  return (
    <>
      <div className="ph-head"><div><h1>Shifts &amp; holidays</h1><div className="sub">A day counts as present at the midpoint of half and full day (6 h for an 8 h shift); half day from the half-day mark. Hours are counted after the break, which is taken from anyone in more than 5 hours.</div></div></div>
      <section className="panel"><div className="panel-h"><h2>Shifts</h2><span className="m">Employees without a shift use General</span></div><div className="panel-b">{shifts.map((s) => row(s))}{row()}</div></section>
      <section className="panel">
        <div className="panel-h"><h2>Holidays</h2><span className="m">Paid days off for everyone</span></div>
        <div className="panel-b">
          <form action={addHoliday} className="toolbar" style={{ marginBottom: 12 }}>
            <input className="input" type="date" name="date" required style={{ width: 170 }} aria-label="Holiday date" />
            <input className="input" name="name" placeholder="e.g. Guru Nanak Jayanti" required style={{ width: 280 }} aria-label="Holiday name" />
            <button className="btn p">Add holiday</button>
          </form>
          {holidays.length === 0 ? <div className="muted">No holidays added yet.</div> : (
            <table className="tbl"><tbody>{holidays.map((h) => (
              <tr key={h.id}><td>{fmtDate(h.date)}</td><td>{h.name}</td><td className="r"><form action={removeHoliday}><input type="hidden" name="id" value={h.id} /><button className="btn sm danger">Remove</button></form></td></tr>
            ))}</tbody></table>
          )}
        </div>
      </section>
    </>
  );
}
