"use client";
import { useEffect, useRef } from "react";
import { useTicked, shownBoxesOf, announceTicks } from "./useTicked";
import { useT } from "@/i18n/client";

/** The header box of a bulk form: ticks or clears every row on show; half-ticked when only some are. */
export function SelectAll({ form }: { form: string }) {
  const { t } = useT();
  const { shown, shownTicked } = useTicked(form);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = shownTicked > 0 && shownTicked < shown; }, [shown, shownTicked]);
  return (
    <input ref={ref} type="checkbox" className="pick" aria-label={t("emps.selectAll")} title={t("emps.selectAll")} checked={shown > 0 && shownTicked === shown} disabled={shown === 0}
      onChange={(e) => { for (const b of shownBoxesOf(form)) b.checked = e.target.checked; announceTicks(); }} />
  );
}
