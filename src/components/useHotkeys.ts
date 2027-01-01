"use client";
import { useEffect, useRef } from "react";

const typing = (el: Element | null) => !!el && (el.matches("input, select, textarea, [contenteditable=true]"));

/**
 * Keyboard shortcuts such as "/", "Escape" or "Alt+ArrowLeft". They do nothing while the user is typing
 * in a field, except Escape.
 */
export function useHotkeys(map: Record<string, (e: KeyboardEvent) => void>) {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const key = `${e.altKey ? "Alt+" : ""}${e.ctrlKey || e.metaKey ? "Ctrl+" : ""}${e.key}`;
      const fn = ref.current[key];
      if (!fn) return;
      if (e.key !== "Escape" && typing(document.activeElement)) return;
      e.preventDefault();
      fn(e);
    };
    document.addEventListener("keydown", on);
    return () => document.removeEventListener("keydown", on);
  }, []);
}
