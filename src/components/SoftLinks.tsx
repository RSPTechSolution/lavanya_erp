"use client";
import type { MouseEvent, ReactNode } from "react";
import { useRouter } from "next/navigation";

/** Plain <a>s inside open without a full page load. For big grids, where a Link per cell makes the page heavy. */
export function SoftLinks({ children }: { children: ReactNode }) {
  const router = useRouter();
  function onClick(e: MouseEvent) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest("a[href]");
    if (!a) return;
    e.preventDefault();
    router.push(a.getAttribute("href")!);
  }
  return <tbody onClick={onClick}>{children}</tbody>;
}
