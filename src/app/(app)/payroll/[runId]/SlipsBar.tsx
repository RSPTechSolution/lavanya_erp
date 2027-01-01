"use client";
import { useT } from "@/i18n/client";
import { useTicked, tickedIds, clearTicks } from "@/components/bulk/useTicked";

export const SLIPS_FORM = "bulk-slips";

/** Once rows are ticked on a finished run: one PDF with only their salary slips. */
export function SlipsBar({ runId }: { runId: number }) {
  const { t } = useT();
  const { n } = useTicked(SLIPS_FORM);
  const off = n ? 0 : -1;
  return (
    <form id={SLIPS_FORM} className={`bulk-bar multi${n ? " on" : ""}`} aria-hidden={!n} onSubmit={(e) => e.preventDefault()}>
      <b role="status" key={n} className="bb-count">{t("emps.selected", { n })}</b>
      <span className="sp" />
      <a className="btn sm p" tabIndex={off} href={n ? `/api/payroll/${runId}/slips.pdf?ids=${tickedIds(SLIPS_FORM).join(",")}` : undefined}
        onClick={(e) => { e.currentTarget.href = `/api/payroll/${runId}/slips.pdf?ids=${tickedIds(SLIPS_FORM).join(",")}`; }}>{t("bulk.slips")}</a>
      <button type="button" className="btn sm ghost" tabIndex={off} onClick={() => clearTicks(SLIPS_FORM)}>{t("emps.clearSelection")}</button>
    </form>
  );
}
