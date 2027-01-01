"use client";
import { useEffect } from "react";

const CARDS = ".card, .panel, .kpi, .st, .theme-pick";

/**
 * Aurora Forge only: a soft light follows the pointer over cards.
 * It writes --mx / --my on the card under the pointer; the CSS in theme-aurora.css paints it.
 * Does nothing in the classic theme or when reduced motion is asked for.
 */
export function Spotlight() {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let last: HTMLElement | null = null;
    const onMove = (e: PointerEvent) => {
      if (reduce.matches || document.documentElement.dataset.theme !== "aurora") return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = (e.target as Element | null)?.closest?.(CARDS) as HTMLElement | null;
        if (last && last !== el) last.removeAttribute("data-lit");
        last = el;
        if (!el) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${e.clientX - r.left}px`);
        el.style.setProperty("--my", `${e.clientY - r.top}px`);
        el.setAttribute("data-lit", "");
      });
    };
    const onLeave = () => { last?.removeAttribute("data-lit"); last = null; };
    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => { cancelAnimationFrame(frame); document.removeEventListener("pointermove", onMove); document.removeEventListener("pointerleave", onLeave); };
  }, []);
  return null;
}
