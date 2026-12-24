import { prisma } from "@/lib/db";

export type ShiftData = { name: string; start: string; end: string; fullDayHours: number; halfDayHours: number; graceMinutes: number; otAllowed: boolean; otAfterHours: number; breakMinutes: number };

/**
 * Add a shift (id null) or change one. A name another shift already has, in any case, is refused:
 * imports find shifts by name, and the database allows each name once.
 */
export async function writeShift(id: number | null, data: ShiftData): Promise<{ ok: true; shift: { id: number } } | { ok: false; taken: string }> {
  const wanted = data.name.trim().toLowerCase();
  const others = await prisma.shift.findMany({ where: id ? { NOT: { id } } : {}, select: { name: true } });
  if (others.some((s) => s.name.trim().toLowerCase() === wanted)) return { ok: false, taken: data.name };
  const shift = id ? await prisma.shift.update({ where: { id }, data }) : await prisma.shift.create({ data });
  return { ok: true, shift };
}
