"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { LogoMark } from "./Logo";
import { useT } from "@/i18n/client";
import { download } from "./download";

/** Call before a navigation that does not come from a link click (router.push), so the loader shows. */
export function startRouteProgress() {
  window.dispatchEvent(new Event("route:start"));
}

/**
 * Thin molten bar across the top while the next page is on its way, and the forge mark over the page
 * when it takes longer than a moment. Client-side on purpose: a loading.tsx boundary around every page
 * stopped same-page navigations (a new date in the day register) from ever finishing.
 */
function Bar() {
  const path = usePathname();
  const query = useSearchParams().toString();
  const { t: tr } = useT();
  const [w, setW] = useState(0);
  const [on, setOn] = useState(false);
  const [slow, setSlow] = useState(false);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const wait = useRef<ReturnType<typeof setTimeout> | null>(null);
  const first = useRef(true);
  const going = useRef<Element | null>(null);

  useEffect(() => {
    function start() {
      if (tick.current) clearInterval(tick.current);
      if (wait.current) clearTimeout(wait.current);
      setOn(true);
      setW(8);
      // creeps towards 90% and waits there: it never claims to be done before the page is
      tick.current = setInterval(() => setW((x) => (x < 90 ? x + (90 - x) * 0.08 : x)), 200);
      wait.current = setTimeout(() => setSlow(true), 1200);
    }
    /** Marks what was clicked, so it lights up at once and stays lit until its page is there. */
    function mark(a: Element | null) {
      going.current?.removeAttribute("data-going");
      a?.setAttribute("data-going", "");
      going.current = a;
    }
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname.startsWith("/api/")) {
        e.preventDefault();
        if (a.hasAttribute("data-busy")) return;
        a.setAttribute("data-busy", "");
        // Shown for a moment even when the file is ready at once.
        void Promise.all([download(a.href), new Promise((r) => setTimeout(r, 500))]).finally(() => a.removeAttribute("data-busy"));
        return;
      }
      if (url.pathname === location.pathname && url.search === location.search) return;
      mark(a);
      start();
    }
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", start);
    window.addEventListener("route:start", start);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", start);
      window.removeEventListener("route:start", start);
    };
  }, []);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (tick.current) clearInterval(tick.current);
    if (wait.current) clearTimeout(wait.current);
    tick.current = null;
    going.current?.removeAttribute("data-going");
    going.current = null;
    setW(100);
    setSlow(false);
    const t = setTimeout(() => { setOn(false); setW(0); }, 420);
    return () => clearTimeout(t);
  }, [path, query]);

  return (
    <>
      <div className={`route-bar${on ? " on" : ""}`} aria-hidden="true">
        <i style={{ transform: `scaleX(${w / 100})` }} />
      </div>
      {slow && (
        <div className="route-veil" role="status" aria-live="polite">
          <span className="sr-only">{tr("common.loadingDots")}</span>
          <div className="forge-load" aria-hidden="true">
            <div className="forge-ring">
              <svg viewBox="0 0 80 80">
                <defs>
                  <linearGradient id="fl-g" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#ffb347" />
                    <stop offset=".55" stopColor="#ff7a2e" />
                    <stop offset="1" stopColor="#e8641e" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <circle cx="40" cy="40" r="34" className="track" />
                <circle cx="40" cy="40" r="34" className="arc" />
              </svg>
              <span className="mark"><LogoMark size={30} /></span>
              <i className="spark s1" /><i className="spark s2" /><i className="spark s3" />
            </div>
            <span className="forge-label">{tr("common.loading")}</span>
          </div>
        </div>
      )}
    </>
  );
}

export function RouteProgress() {
  return <Suspense fallback={null}><Bar /></Suspense>;
}
