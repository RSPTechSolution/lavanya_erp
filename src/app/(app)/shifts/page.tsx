import { DateField } from "@/components/DateField";
import { Submit } from "@/components/Submit";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeShift } from "@/lib/attendance/shifts";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { audit } from "@/lib/audit";
import { recalcShift } from "@/lib/attendance/recalc-shift";
import { getT } from "@/i18n/server";
import { dateIn } from "@/i18n";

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
  const saved = await writeShift(id, data);
  if (!saved.ok) redirect(`/shifts?taken=${encodeURIComponent(saved.taken)}`);
  const s = saved.shift;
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

export default async function ShiftsPage({ searchParams }: { searchParams: Promise<{ taken?: string }> }) {
  await requireAdmin();
  const { taken } = await searchParams;
  const { lang, t } = await getT();
  const [shifts, holidays] = await Promise.all([prisma.shift.findMany({ orderBy: { id: "asc" } }), prisma.holiday.findMany({ orderBy: { date: "asc" } })]);
  const row = (s?: (typeof shifts)[number]) => (
    <form action={saveShift} key={s?.id ?? "new"} style={{ display: "grid", gridTemplateColumns: "1.3fr repeat(7, 1fr) 0.9fr auto", gap: 10, alignItems: "end", padding: "12px 0", borderTop: "1px solid var(--s1)" }}>
      {s && <input type="hidden" name="id" value={s.id} />}
      <div className="field"><label>{t("shift.name")}</label><input className="input sm" name="name" defaultValue={s?.name ?? ""} placeholder={t("shift.nameExample")} required /></div>
      <div className="field"><label>{t("shift.starts")}</label><input className="input sm" type="time" name="start" defaultValue={s?.start ?? "09:00"} required /></div>
      <div className="field"><label>{t("shift.ends")}</label><input className="input sm" type="time" name="end" defaultValue={s?.end ?? "17:00"} required /></div>
      <div className="field"><label>{t("shift.fullDay")}</label><input className="input sm" type="number" step="0.5" name="fullDayHours" defaultValue={s?.fullDayHours ?? 8} /></div>
      <div className="field"><label>{t("shift.halfDay")}</label><input className="input sm" type="number" step="0.5" name="halfDayHours" defaultValue={s?.halfDayHours ?? 4} /></div>
      <div className="field"><label>{t("shift.grace")}</label><input className="input sm" type="number" name="graceMinutes" defaultValue={s?.graceMinutes ?? 15} /></div>
      <div className="field"><label>{t("shift.break")}</label><input className="input sm" type="number" min="0" step="5" name="breakMinutes" defaultValue={s?.breakMinutes ?? 30} title={t("shift.breakHint")} /></div>
      <div className="field"><label>{t("shift.otAfter")}</label><input className="input sm" type="number" step="0.5" name="otAfterHours" defaultValue={s?.otAfterHours ?? 8} /></div>
      <label className="check" style={{ paddingBottom: 7 }}><input type="checkbox" name="otAllowed" defaultChecked={s?.otAllowed ?? false} /> {t("shift.payOt")}</label>
      <Submit className={s ? "btn sm" : "btn sm p"}>{s ? t("common.save") : t("shift.add")}</Submit>
    </form>
  );
  return (
    <>
      <div className="ph-head"><div><h1>{t("shift.title")}</h1><div className="sub">{t("shift.sub")}</div></div></div>
      <section className="panel"><div className="panel-h"><h2>{t("shift.shifts")}</h2><span className="m">{t("shift.noShiftNote")}</span></div><div className="panel-b">{taken && <div className="notice err" role="alert">{t("shift.nameTaken", { name: taken })}</div>}{shifts.map((s) => row(s))}{row()}</div></section>
      <section className="panel">
        <div className="panel-h"><h2>{t("shift.holidays")}</h2><span className="m">{t("shift.holidaysNote")}</span></div>
        <div className="panel-b">
          <form action={addHoliday} className="toolbar" style={{ marginBottom: 12 }}>
            <DateField name="date" required style={{ width: 170 }} aria-label={t("shift.holidayDate")} />
            <input className="input" name="name" placeholder={t("shift.holidayExample")} required style={{ width: 280 }} aria-label={t("shift.holidayName")} />
            <Submit className="btn p">{t("shift.addHoliday")}</Submit>
          </form>
          {holidays.length === 0 ? <div className="muted">{t("shift.noHolidays")}</div> : (
            <table className="tbl"><tbody>{holidays.map((h) => (
              <tr key={h.id}><td>{dateIn(lang, h.date)}</td><td>{h.name}</td><td className="r"><form action={removeHoliday}><input type="hidden" name="id" value={h.id} /><Submit className="btn sm danger">{t("profile.remove")}</Submit></form></td></tr>
            ))}</tbody></table>
          )}
        </div>
      </section>
    </>
  );
}
