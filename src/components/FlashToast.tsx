"use client";
import { useEffect, useRef } from "react";
import { toast } from "./Toasts";

/**
 * A message the server sent back in the address after an action: shown once as a toast, and the
 * params that carried it are taken out so a reload does not show it again.
 */
export function FlashToast({ msg, kind = "ok", drop }: { msg: string; kind?: "ok" | "err"; drop: string[] }) {
  const shown = useRef(false);
  useEffect(() => {
    if (shown.current) return;
    shown.current = true;
    toast(msg, kind);
    const u = new URL(window.location.href);
    for (const k of drop) u.searchParams.delete(k);
    window.history.replaceState(window.history.state, "", u.href);
  }, [msg, kind, drop]);
  return null;
}
