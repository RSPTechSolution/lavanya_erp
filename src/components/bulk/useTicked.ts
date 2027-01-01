"use client";
import { useEffect, useState } from "react";

/** Row boxes belong to a bulk form through form="<id>" and name="ids". */
export const boxesOf = (form: string) => [...document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name=ids][form=${form}]`)];
/** Boxes on rows the list shows now (this page, this filter). */
export const shownBoxesOf = (form: string) => boxesOf(form).filter((b) => !b.closest("tr")?.hidden);
/** Boxes on every row that matches the list's filter, on any page. */
export const matchingBoxesOf = (form: string) => boxesOf(form).filter((b) => { const tr = b.closest("tr"); return !!tr && (tr.hasAttribute("data-match") || !tr.hidden); });
export const tickedIds = (form: string) => boxesOf(form).filter((b) => b.checked).map((b) => Number(b.value));
export const announceTicks = () => document.dispatchEvent(new Event("bulk-change"));
export const clearTicks = (form: string) => { for (const b of boxesOf(form)) b.checked = false; announceTicks(); };

/** How many rows of one bulk form are ticked, kept in step with the boxes, Select all and the list's filters. */
export function useTicked(form: string) {
  const [state, set] = useState({ n: 0, shown: 0, shownTicked: 0, matching: 0 });
  useEffect(() => {
    const count = () => {
      const b = boxesOf(form), s = shownBoxesOf(form);
      set({ n: b.filter((x) => x.checked).length, shown: s.length, shownTicked: s.filter((x) => x.checked).length, matching: matchingBoxesOf(form).length });
    };
    // A new search, department or tab clears the ticks, so an action never reaches rows out of sight.
    const clear = () => { for (const x of boxesOf(form)) x.checked = false; count(); };
    count();
    const onChange = (e: Event) => { const el = e.target as HTMLInputElement | null; if (el?.name === "ids" && el.getAttribute("form") === form) count(); };
    document.addEventListener("change", onChange);
    document.addEventListener("bulk-change", count);
    document.addEventListener("list-change", clear);
    // A page change shows other rows: recount once the list has hidden and shown them.
    const mo = new MutationObserver(() => count());
    const tbody = boxesOf(form)[0]?.closest("tbody");
    if (tbody) mo.observe(tbody, { subtree: true, attributes: true, attributeFilter: ["hidden"] });
    return () => { document.removeEventListener("change", onChange); document.removeEventListener("bulk-change", count); document.removeEventListener("list-change", clear); mo.disconnect(); };
  }, [form]);
  return state;
}
