"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/** Thin molten bar across the top while the next page is on its way. Starts on any in-app link click. */
function Bar() {
  const path = usePathname();
  const query = useSearchParams().toString();
  const [w, setW] = useState(0);
  const [on, setOn] = useState(false);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const first = useRef(true);

  useEffect(() => {
    function start() {
      if (tick.current) clearInterval(tick.current);
      setOn(true);
      setW(8);
      // creeps towards 90% and waits there: it never claims to be done before the page is
      tick.current = setInterval(() => setW((x) => (x < 90 ? x + (90 - x) * 0.08 : x)), 200);
    }
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      start();
    }
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", start);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", start);
    };
  }, []);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (tick.current) clearInterval(tick.current);
    tick.current = null;
    setW(100);
    const t = setTimeout(() => { setOn(false); setW(0); }, 420);
    return () => clearTimeout(t);
  }, [path, query]);

  return (
    <div className={`route-bar${on ? " on" : ""}`} aria-hidden="true">
      <i style={{ transform: `scaleX(${w / 100})` }} />
    </div>
  );
}

export function RouteProgress() {
  return <Suspense fallback={null}><Bar /></Suspense>;
}
