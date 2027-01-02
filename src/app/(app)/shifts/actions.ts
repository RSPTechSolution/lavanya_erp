"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeShift } from "@/lib/attendance/shifts";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { audit } from "@/lib/audit";
import { recalcShift } from "@/lib/attendance/recalc-shift";

export async function saveShift(form: FormData) {
  const me = await requireUser();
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

export async function addHoliday(form: FormData) {
  const me = await requireUser();
  const date = String(form.get("date"));
  const name = String(form.get("name")).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !name) return;
  const h = await prisma.holiday.upsert({ where: { date }, create: { date, name }, update: { name } });
  await audit(me.id, "Holiday", h.id, "CREATE", { date, name });
  revalidatePath("/shifts");
}

export async function removeHoliday(form: FormData) {
  const me = await requireUser();
  const id = Number(form.get("id"));
  await prisma.holiday.delete({ where: { id } });
  await audit(me.id, "Holiday", id, "DELETE", {});
  revalidatePath("/shifts");
}
