"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { matches, pageOf, PER_PAGE, type ListRow } from "@/lib/ui/list";
import { useHotkeys } from "@/components/useHotkeys";
import { Icon } from "@/components/Icon";
import { useT } from "@/i18n/client";

export type ListState = { q: string; dept: string; tab: string; page: number; per: number };
type Tab = { key: string; label: string };
const KEYS = ["q", "dept", "tab", "page", "per"] as const;

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

function readUrl(): Partial<ListState> | null {
  const p = new URLSearchParams(window.location.search);
  if (!KEYS.some((k) => p.has(k))) return null;
  return { q: p.get("q") ?? "", dept: p.get("dept") ?? "", tab: p.get("tab") ?? "all", page: Number(p.get("page")) || 1, per: Number(p.get("per")) || 25 };
}

/** Writes the filter into the address (keeping other params, such as the date) without a reload. */
function writeUrl(s: ListState) {
  const u = new URL(window.location.href);
  const set = (k: string, v: string, empty: string) => (v && v !== empty ? u.searchParams.set(k, v) : u.searchParams.delete(k));
  set("q", s.q, ""); set("dept", s.dept, ""); set("tab", s.tab, "all"); set("page", String(s.page), "1"); set("per", String(s.per), "25");
  u.searchParams.delete("show");
  if (u.href !== window.location.href) window.history.replaceState(window.history.state, "", u.href);
}

/**
 * Search, department chips, tabs and pages over a server-rendered table. Rows are never removed, only hidden,
 * so anything typed in a row that is filtered out is still there when it shows again. Each <tr> carries data-row={id}.
 */
export function ListView({ id, rows, tabs, initial, children, showDepts = true }: {
  id: string; rows: ListRow[]; tabs?: Tab[]; initial: Partial<ListState>; children: ReactNode; showDepts?: boolean;
}) {
  const { t } = useT();
  const [s, setS] = useState<ListState>(() => ({ q: "", dept: "", tab: "all", page: 1, per: 25, ...Object.fromEntries(Object.entries(initial).filter(([, v]) => v !== undefined && v !== "")) }));
  const box = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [ready, setReady] = useState(false);
  // Rows rise in once, on the first paint; a search or page change shows them at once.
  const [settled, setSettled] = useState(false);
  useEffect(() => { const id = setTimeout(() => setSettled(true), 1100); return () => clearTimeout(id); }, []);

  // Come back to the last filter when the address carries none.
  useEffect(() => {
    if (readUrl()) return;
    try {
      const saved = JSON.parse(localStorage.getItem(`list:${id}`) ?? "null") as Partial<ListState> | null;
      if (saved) setS((x) => ({ ...x, ...saved }));
    } catch { /* a bad saved value is ignored */ }
  }, [id]);

  useEffect(() => {
    writeUrl(s);
    try { localStorage.setItem(`list:${id}`, JSON.stringify(s)); } catch { /* private mode */ }
  }, [s, id]);

  const update = (patch: Partial<ListState>) => {
    setS((x) => ({ ...x, page: 1, ...patch }));
    if (!("page" in patch) || Object.keys(patch).length > 1) document.dispatchEvent(new Event("list-change"));
  };

  const base = { q: s.q, dept: s.dept, tab: "all" };
  const shown = useMemo(() => rows.filter((r) => matches(r, { q: s.q, dept: s.dept, tab: s.tab })), [rows, s.q, s.dept, s.tab]);
  const tabCount = (key: string) => rows.filter((r) => matches(r, { ...base, tab: key })).length;
  const depts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) if (r.dept && matches(r, { q: s.q, dept: "", tab: s.tab })) m.set(r.dept, (m.get(r.dept) ?? 0) + 1);
    for (const r of rows) if (r.dept && !m.has(r.dept)) m.set(r.dept, 0);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [rows, s.q, s.tab]);
  const pg = pageOf(shown.length, s.page, s.per);
  const matching = useMemo(() => new Set(shown.map((r) => r.id)), [shown]);
  const onPage = useMemo(() => new Set(shown.slice(pg.from, pg.to).map((r) => r.id)), [shown, pg.from, pg.to]);

  // Hide what is filtered out or on another page; number the visible rows for the rise-in stagger.
  useIso(() => {
    const trs = box.current?.querySelectorAll<HTMLTableRowElement>("tr[data-row]") ?? [];
    for (const tr of trs) {
      const id = Number(tr.dataset.row);
      tr.toggleAttribute("data-match", matching.has(id));
      tr.hidden = !onPage.has(id);
    }
    if (!ready) setReady(true);
  });

  // The sliding pill under the chosen tab.
  const seg = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  useIso(() => {
    const on = seg.current?.querySelector<HTMLElement>(".on");
    if (on) setPill((p) => (p && p.x === on.offsetLeft && p.w === on.offsetWidth ? p : { x: on.offsetLeft, w: on.offsetWidth }));
  });

  useHotkeys({
    "/": () => search.current?.focus(),
    Escape: () => { if (document.activeElement === search.current) { if (s.q) update({ q: "" }); else search.current?.blur(); } },
  });

  const pages = pageButtons(pg.page, pg.pages);
  return (
    <>
      <div className="lv-bar">
        <label className="lv-search">
          <Icon name="search" size={16} />
          <input ref={search} className="input" type="search" value={s.q} placeholder={t("list.search")} aria-label={t("list.search")}
            onChange={(e) => update({ q: e.target.value })} />
          <kbd aria-hidden>/</kbd>
        </label>
        {tabs && tabs.length > 0 && (
          <div className="seg lv-tabs" ref={seg} role="tablist">
            {pill && <span className="lv-pill" style={{ transform: `translateX(${pill.x}px)`, width: pill.w }} aria-hidden />}
            {tabs.map((x) => (
              <button key={x.key} type="button" role="tab" aria-selected={s.tab === x.key} className={s.tab === x.key ? "on" : ""} onClick={() => update({ tab: x.key })}>
                {x.label} <Count n={tabCount(x.key)} />
              </button>
            ))}
          </div>
        )}
      </div>
      {showDepts && depts.length > 1 && (
        <div className="lv-depts" role="group" aria-label={t("list.allDepts")}>
          <button type="button" className={`lv-chip${s.dept === "" ? " on" : ""}`} onClick={() => update({ dept: "" })}>{t("list.allDepts")}</button>
          {depts.map(([d, n]) => (
            <button key={d} type="button" className={`lv-chip${s.dept === d ? " on" : ""}${n === 0 ? " zero" : ""}`} onClick={() => update({ dept: s.dept === d ? "" : d })}>{d} <Count n={n} /></button>
          ))}
        </div>
      )}
      {/* Until the list has run, CSS keeps the page's worth of rows, so the whole list never flashes in. */}
      <div ref={box} className={settled ? "lv-body" : "lv-body rise"} data-pre={ready ? undefined : s.per}>{children}</div>
      {shown.length === 0 && rows.length > 0 && (
        <div className="empty lv-empty">
          <b>{s.q ? t("list.noMatch", { q: s.q }) : t("list.noneHere")}</b>
          <button type="button" className="btn sm" onClick={() => update({ q: "", dept: "", tab: "all" })}>{t("list.clear")}</button>
        </div>
      )}
      {shown.length > 0 && (
        <nav className="lv-pager" aria-label={t("list.pages")}>
          <span className="muted">{t("list.range", { from: pg.from + 1, to: pg.to, n: shown.length })}</span>
          <span className="sp" />
          {pg.pages > 1 && (
            <div className="lv-pages">
              <button type="button" className="lv-pg" disabled={pg.page === 1} onClick={() => update({ page: pg.page - 1 })} aria-label={t("list.prev")}>‹</button>
              {pages.map((p, i) => p === 0
                ? <span key={`g${i}`} className="lv-gap">…</span>
                : <button key={p} type="button" className={`lv-pg${p === pg.page ? " on" : ""}`} aria-current={p === pg.page ? "page" : undefined} aria-label={t("list.page", { n: p })} onClick={() => update({ page: p })}>{p}</button>)}
              <button type="button" className="lv-pg" disabled={pg.page === pg.pages} onClick={() => update({ page: pg.page + 1 })} aria-label={t("list.next")}>›</button>
            </div>
          )}
          <label className="lv-per">
            <span className="muted">{t("list.perPage")}</span>
            <select className="select" value={s.per} onChange={(e) => update({ per: Number(e.target.value) })}>
              {PER_PAGE.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </nav>
      )}
    </>
  );
}

/** A count that pops when it changes (the key remounts it, which replays the animation). */
function Count({ n }: { n: number }) {
  return <span className="lv-n" key={n}>{n}</span>;
}

/** Page numbers to show: first, last, and two either side of the current; 0 marks a gap. */
function pageButtons(cur: number, total: number): number[] {
  const out: number[] = [];
  for (let p = 1; p <= total; p++) {
    if (p === 1 || p === total || Math.abs(p - cur) <= 1) out.push(p);
    else if (out[out.length - 1] !== 0) out.push(0);
  }
  return out;
}
