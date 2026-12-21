"use client";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { useFormStatus } from "react-dom";

const SEEN_MS = 400; // long enough to notice, even when the server answers at once

/** A form's submit button: shows a spinner and takes no second click until the action has finished. */
export function Submit({ disabled, name, value, ...rest }: ComponentProps<"button">) {
  const { pending, data } = useFormStatus();
  const mine = pending && (!name || data?.get(name) === String(value));
  const [busy, setBusy] = useState(false);
  const since = useRef(0);
  useEffect(() => {
    if (mine) { since.current = Date.now(); setBusy(true); return; }
    const t = setTimeout(() => setBusy(false), Math.max(0, SEEN_MS - (Date.now() - since.current)));
    return () => clearTimeout(t);
  }, [mine]);
  return <button {...rest} name={name} value={value} disabled={disabled || pending || busy} aria-busy={mine || busy || undefined} />;
}
