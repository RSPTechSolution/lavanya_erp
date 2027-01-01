"use client";
import Link from "@/components/Link";
import { useRef } from "react";
import { useRouter } from "next/navigation";
import { addDays } from "@/lib/attendance/dates";
import { startRouteProgress } from "@/components/RouteProgress";
import { useT } from "@/i18n/client";
import { useHotkeys } from "@/components/useHotkeys";

/**
 * ← date → for the day register. The box always shows the day on screen (it is keyed by it),
 * picking a day goes there, and the arrows step from that same day.
 */
/** Alt+← and Alt+→ step a day too. The list filters come back on the new day from where the list saved them. */
export function DateNav({ date }: { date: string }) {
  const router = useRouter();
  const { t } = useT();
  const href = (d: string) => `?date=${d}`;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Typing a date sends a "valid" value after nearly every digit (01, then 10, then the month…),
  // so wait for a pause before going there. Enter goes at once.
  function go(v: string, now = false) {
    if (timer.current) clearTimeout(timer.current);
    if (!/^(19|20)\d{2}-\d{2}-\d{2}$/.test(v) || v === date) return;
    const goNow = () => { startRouteProgress(); router.push(href(v)); };
    if (now) goNow();
    else timer.current = setTimeout(goNow, 600);
  }
  const cancel = () => { if (timer.current) clearTimeout(timer.current); };
  const step = (n: number) => { cancel(); startRouteProgress(); router.push(href(addDays(date, n))); };
  useHotkeys({ "Alt+ArrowLeft": () => step(-1), "Alt+ArrowRight": () => step(1) });
  return (
    <>
      <Link className="btn" href={href(addDays(date, -1))} aria-label={t("common.previousDay")} onClick={cancel}>←</Link>
      <input
        key={date}
        className="input"
        type="date"
        defaultValue={date}
        style={{ width: 160 }}
        aria-label={t("common.date")}
        onChange={(e) => go(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") go(e.currentTarget.value, true); }}
      />
      <Link className="btn" href={href(addDays(date, 1))} aria-label={t("common.nextDay")} onClick={cancel}>→</Link>
    </>
  );
}
