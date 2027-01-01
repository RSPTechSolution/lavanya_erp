"use client";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { useFormStatus } from "react-dom";

const SEEN_MS = 400; // long enough to notice, even when the server answers at once
const DONE_MS = 1600;

/** Has the form (or the panel around it) an error on show? Then the click did not go through. */
export function formShowsError(btn: HTMLElement | null): boolean {
  const scope = btn?.closest("form")?.parentElement ?? btn?.parentElement;
  return !!scope?.querySelector('[role="alert"], .notice.err');
}

/**
 * A form's submit button: shows a spinner and takes no second click until the action has finished,
 * then a short tick (or a shake, when the form shows an error) so the user sees the click went through.
 */
export function Submit({ disabled, name, value, ...rest }: ComponentProps<"button">) {
  const { pending, data } = useFormStatus();
  const mine = pending && (!name || data?.get(name) === String(value));
  const [busy, setBusy] = useState(false);
  const since = useRef(0);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (mine) { since.current = Date.now(); setBusy(true); return; }
    const t = setTimeout(() => setBusy(false), Math.max(0, SEEN_MS - (Date.now() - since.current)));
    return () => clearTimeout(t);
  }, [mine]);
  useDoneFlash(btn, busy);
  return <button ref={btn} {...rest} name={name} value={value} disabled={disabled || pending || busy} aria-busy={mine || busy || undefined} />;
}

/** A button for a form driven by useActionState: pass its `pending`; it gets the same spinner, tick and shake. */
export function BusyButton({ pending, disabled, ...rest }: ComponentProps<"button"> & { pending: boolean }) {
  const btn = useRef<HTMLButtonElement>(null);
  useDoneFlash(btn, pending);
  return <button ref={btn} {...rest} disabled={disabled || pending} aria-busy={pending || undefined} />;
}

/** After `busy` goes from true to false, mark the button data-done="ok" or "err" for a moment. */
export function useDoneFlash(btn: React.RefObject<HTMLElement | null>, busy: boolean) {
  const was = useRef(false);
  useEffect(() => {
    if (busy) { was.current = true; return; }
    if (!was.current) return;
    was.current = false;
    const el = btn.current;
    if (!el) return;
    // Let the page paint the action's answer first, then look for an error.
    const t0 = setTimeout(() => el.setAttribute("data-done", formShowsError(el) ? "err" : "ok"), 60);
    const t1 = setTimeout(() => el.removeAttribute("data-done"), DONE_MS);
    return () => { clearTimeout(t0); clearTimeout(t1); };
  }, [busy, btn]);
}
