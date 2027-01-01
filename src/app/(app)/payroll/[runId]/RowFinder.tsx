"use client";
import { EmployeePicker } from "@/components/EmployeePicker";
import { useT } from "@/i18n/client";
import type { PersonOption } from "@/lib/ui/people";

/** Salary sheet: type a name or code, the page scrolls to that employee's row and lights it up. */
export function RowFinder({ people }: { people: PersonOption[] }) {
  const { t } = useT();
  function jump(id: number) {
    const row = document.getElementById(`slip-${id}`);
    if (!row) return;
    row.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    row.classList.remove("row-found");
    void row.offsetWidth; // restart the glow when the same row is found again
    row.classList.add("row-found");
    row.querySelector<HTMLElement>("input:not([type=hidden]), button, a")?.focus({ preventScroll: true });
  }
  return <EmployeePicker people={people} onPick={jump} aria-label={t("pick.find")} style={{ width: 320 }} />;
}
