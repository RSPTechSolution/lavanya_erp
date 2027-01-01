"use client";
import { useEffect, useRef, useState } from "react";
import { deleteEmployeesAction } from "./actions";
import { Submit } from "@/components/Submit";
import { Icon } from "@/components/Icon";
import { useT } from "@/i18n/client";

const FORM = "bulk-del";
const boxes = () => [...document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name=ids][form=${FORM}]`)];
/** Boxes on rows the list shows now (this page, this filter). */
const shownBoxes = () => boxes().filter((b) => !b.closest("tr")?.hidden);
/** Boxes on every row that matches the filter, on any page. */
const matchingBoxes = () => boxes().filter((b) => { const tr = b.closest("tr"); return !!tr && (tr.hasAttribute("data-match") || !tr.hidden); });
const announce = () => document.dispatchEvent(new Event("bulk-change"));

/** How many rows are ticked, kept in step with the row boxes, Select all and the list's filters. */
function useTicked() {
  const [state, set] = useState({ n: 0, shown: 0, shownTicked: 0, matching: 0 });
  useEffect(() => {
    const count = () => {
      const b = boxes(), s = shownBoxes();
      set({ n: b.filter((x) => x.checked).length, shown: s.length, shownTicked: s.filter((x) => x.checked).length, matching: matchingBoxes().length });
    };
    // A new search, department or tab clears the ticks, so an action never reaches rows out of sight.
    const clear = () => { for (const x of boxes()) x.checked = false; count(); };
    count();
    const onChange = (e: Event) => { if ((e.target as HTMLInputElement | null)?.form?.id === FORM) count(); };
    document.addEventListener("change", onChange);
    document.addEventListener("bulk-change", count);
    document.addEventListener("list-change", clear);
    // A page change shows other rows: recount once the list has hidden and shown them.
    const mo = new MutationObserver(() => count());
    const tbody = boxes()[0]?.closest("tbody");
    if (tbody) mo.observe(tbody, { subtree: true, attributes: true, attributeFilter: ["hidden"] });
    return () => { document.removeEventListener("change", onChange); document.removeEventListener("bulk-change", count); document.removeEventListener("list-change", clear); mo.disconnect(); };
  }, []);
  return state;
}

/** The header box: ticks or clears every row on show; half-ticked when only some are. */
export function SelectAll() {
  const { t } = useT();
  const { shown, shownTicked } = useTicked();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = shownTicked > 0 && shownTicked < shown; }, [shown, shownTicked]);
  return (
    <input ref={ref} type="checkbox" className="pick" aria-label={t("emps.selectAll")} title={t("emps.selectAll")} checked={shown > 0 && shownTicked === shown} disabled={shown === 0}
      onChange={(e) => { for (const b of shownBoxes()) b.checked = e.target.checked; announce(); }} />
  );
}

/** The bar that appears once rows are ticked: how many, Select all that match, Clear, and Delete selected (asks first). */
export function BulkDeleteBar({ hr }: { hr: boolean }) {
  const { t } = useT();
  const { n, shown, shownTicked, matching } = useTicked();
  const more = shown > 0 && shownTicked === shown && matching > n;
  return (
    <form id={FORM} action={deleteEmployeesAction} className={`bulk-bar${n ? " on" : ""}`} aria-hidden={!n}
      onSubmit={(e) => { if (!n || !confirm(t(hr ? "emps.deleteManyConfirmHr" : "emps.deleteManyConfirm", { n }))) e.preventDefault(); }}>
      <b role="status">{t("emps.selected", { n })}</b>
      {more && <button type="button" className="btn sm" tabIndex={n ? 0 : -1} onClick={() => { for (const b of matchingBoxes()) b.checked = true; announce(); }}>{t("list.selectAllMatching", { n: matching })}</button>}
      <button type="button" className="btn sm" tabIndex={n ? 0 : -1} onClick={() => { for (const b of boxes()) b.checked = false; announce(); }}>{t("emps.clearSelection")}</button>
      <Submit className="btn sm danger" tabIndex={n ? 0 : -1} disabled={!n}><Icon name="trash" size={15} /> {t("emps.deleteSelected")}</Submit>
    </form>
  );
}
