"use client";
import { useEffect, useRef, useState } from "react";
import { deleteEmployeesAction } from "./actions";
import { Submit } from "@/components/Submit";
import { Icon } from "@/components/Icon";
import { useT } from "@/i18n/client";

const FORM = "bulk-del";
const boxes = () => [...document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name=ids][form=${FORM}]`)];
const announce = () => document.dispatchEvent(new Event("bulk-change"));

/** How many rows are ticked, kept in step with the row boxes and Select all. */
function useTicked() {
  const [state, set] = useState({ n: 0, all: 0 });
  useEffect(() => {
    const count = () => { const b = boxes(); set({ n: b.filter((x) => x.checked).length, all: b.length }); };
    count();
    const onChange = (e: Event) => { if ((e.target as HTMLInputElement | null)?.form?.id === FORM) count(); };
    document.addEventListener("change", onChange);
    document.addEventListener("bulk-change", count);
    return () => { document.removeEventListener("change", onChange); document.removeEventListener("bulk-change", count); };
  }, []);
  return state;
}

/** The header box: ticks or clears every row shown; half-ticked when only some are. */
export function SelectAll() {
  const { t } = useT();
  const { n, all } = useTicked();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = n > 0 && n < all; }, [n, all]);
  return (
    <input ref={ref} type="checkbox" className="pick" aria-label={t("emps.selectAll")} title={t("emps.selectAll")} checked={all > 0 && n === all} disabled={all === 0}
      onChange={(e) => { for (const b of boxes()) b.checked = e.target.checked; announce(); }} />
  );
}

/** The bar that appears once rows are ticked: how many, Clear, and Delete selected (asks first). */
export function BulkDeleteBar({ hr }: { hr: boolean }) {
  const { t } = useT();
  const { n } = useTicked();
  return (
    <form id={FORM} action={deleteEmployeesAction} className={`bulk-bar${n ? " on" : ""}`} aria-hidden={!n}
      onSubmit={(e) => { if (!n || !confirm(t(hr ? "emps.deleteManyConfirmHr" : "emps.deleteManyConfirm", { n }))) e.preventDefault(); }}>
      <b role="status">{t("emps.selected", { n })}</b>
      <button type="button" className="btn sm" tabIndex={n ? 0 : -1} onClick={() => { for (const b of boxes()) b.checked = false; announce(); }}>{t("emps.clearSelection")}</button>
      <Submit className="btn sm danger" tabIndex={n ? 0 : -1} disabled={!n}><Icon name="trash" size={15} /> {t("emps.deleteSelected")}</Submit>
    </form>
  );
}
