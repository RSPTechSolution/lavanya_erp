import { fmtTime } from "@/lib/format";

type Day = { inTime: Date | null; outTime: Date | null; status: string; lateMinutes: number };
export type CellTimes = { inT: string; outT: string; late: boolean; missing: boolean; title: string };

/** IN over OUT for one day of the monthly grid; null when the day has no punch. */
export function cellTimes(day: Day | undefined): CellTimes | null {
  if (!day || (!day.inTime && !day.outTime)) return null;
  const inT = day.inTime ? fmtTime(day.inTime) : "";
  const missing = day.status === "MP" && !day.outTime;
  const outT = day.outTime ? fmtTime(day.outTime) : missing ? "!" : "";
  const late = day.lateMinutes > 0;
  const title = `IN ${inT || "—"} · OUT ${day.outTime ? outT : "—"}${late ? ` · late ${day.lateMinutes}m` : ""}`;
  return { inT, outT, late, missing, title };
}
