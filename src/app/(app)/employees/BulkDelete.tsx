"use client";
import { useEffect, useRef, useState } from "react";
import { deleteEmployeesAction, bulkEmployeesAction } from "./actions";
import { Submit } from "@/components/Submit";
import { Icon } from "@/components/Icon";
import { useT } from "@/i18n/client";
import { SelectAll as SelectAllOf } from "@/components/bulk/SelectAll";
import { useTicked, matchingBoxesOf, tickedIds, clearTicks, announceTicks } from "@/components/bulk/useTicked";

const FORM = "bulk-del";

/** The header box of the employee list. */
export function SelectAll() {
  return <SelectAllOf form={FORM} />;
}

/** A small box that opens under a bar button, closes on Escape or a click outside. */
function Pop({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", out); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", out); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="bb-pop" ref={ref}>
      <button type="button" className="btn sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{label} <span aria-hidden>▾</span></button>
      {open && <div className="bb-pop-box">{children}</div>}
    </div>
  );
}

/**
 * The bar that appears once rows are ticked: how many, Select all that match, then Active, Inactive,
 * Department, Shift, Excel and Delete. Every change asks first.
 */
export function BulkDeleteBar({ hr, shifts, departments }: { hr: boolean; shifts: { id: number; name: string }[]; departments: string[] }) {
  const { t } = useT();
  const { n, shown, shownTicked, matching } = useTicked(FORM);
  const more = shown > 0 && shownTicked === shown && matching > n;
  const off = n ? 0 : -1;
  const dept = useRef<HTMLInputElement>(null);
  const shift = useRef<HTMLSelectElement>(null);
  const opField = useRef<HTMLInputElement>(null);

  function ask(e: React.FormEvent<HTMLFormElement>) {
    const by = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const op = by?.name === "op" ? by.value : "delete";
    // React leaves out the name and value of a button that has its own formAction, so the op rides in a hidden field.
    if (opField.current) opField.current.value = op;
    const msg =
      op === "active" ? t("bulk.confirmActive", { n })
      : op === "inactive" ? t("bulk.confirmInactive", { n })
      : op === "department" ? t("bulk.confirmDept", { n, d: dept.current?.value.trim() ?? "" })
      : op === "shift" ? t("bulk.confirmShift", { n, s: shift.current?.selectedOptions[0]?.text ?? "" })
      : t(hr ? "emps.deleteManyConfirmHr" : "emps.deleteManyConfirm", { n });
    if (!n || (op === "department" && !dept.current?.value.trim()) || !confirm(msg)) e.preventDefault();
  }

  return (
    <form id={FORM} action={deleteEmployeesAction} className={`bulk-bar multi${n ? " on" : ""}`} aria-hidden={!n} onSubmit={ask}>
      <input ref={opField} type="hidden" name="op" defaultValue="" />
      <b role="status" key={n} className="bb-count">{t("emps.selected", { n })}</b>
      {more && <button type="button" className="btn sm ghost" tabIndex={off} onClick={() => { for (const b of matchingBoxesOf(FORM)) b.checked = true; announceTicks(); }}>{t("list.selectAllMatching", { n: matching })}</button>}
      <span className="sp" />
      <Submit className="btn sm" tabIndex={off} formAction={bulkEmployeesAction} name="op" value="active">{t("bulk.active")}</Submit>
      <Submit className="btn sm" tabIndex={off} formAction={bulkEmployeesAction} name="op" value="inactive">{t("bulk.inactive")}</Submit>
      <Pop label={t("bulk.department")}>
        <input ref={dept} className="input sm" name="department" list="bulk-depts" placeholder={t("bulk.deptPh")} maxLength={60} />
        <datalist id="bulk-depts">{departments.map((d) => <option key={d} value={d} />)}</datalist>
        <Submit className="btn sm p" formAction={bulkEmployeesAction} name="op" value="department">{t("bulk.apply")}</Submit>
      </Pop>
      {shifts.length > 0 && (
        <Pop label={t("bulk.shift")}>
          <select ref={shift} className="select" name="shiftId" defaultValue={shifts[0].id}>
            {shifts.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <Submit className="btn sm p" formAction={bulkEmployeesAction} name="op" value="shift">{t("bulk.apply")}</Submit>
        </Pop>
      )}
      <button type="button" className="btn sm" tabIndex={off} onClick={() => { window.location.href = `/api/employees/export?ids=${tickedIds(FORM).join(",")}`; }}>{t("bulk.export")}</button>
      <button type="button" className="btn sm ghost" tabIndex={off} onClick={() => clearTicks(FORM)}>{t("emps.clearSelection")}</button>
      <Submit className="btn sm danger" tabIndex={off} disabled={!n}><Icon name="trash" size={15} /> {t("emps.deleteSelected")}</Submit>
    </form>
  );
}
