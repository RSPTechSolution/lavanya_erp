"use client";
import { useState } from "react";
import { useT } from "@/i18n/client";

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">;

/** A password box with an eye button to show or hide what was typed, and a Caps Lock warning. */
export function PasswordInput({ className = "input", ...rest }: Props) {
  const { t } = useT();
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const key = (e: React.KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState?.("CapsLock") ?? false);
  return (
    <span className="pw">
      <input {...rest} className={`${className} pw-input`} type={show ? "text" : "password"} onKeyDown={(e) => { key(e); rest.onKeyDown?.(e); }} onKeyUp={key} onBlur={(e) => { setCaps(false); rest.onBlur?.(e); }} />
      <button type="button" className={`pw-eye${show ? " on" : ""}`} aria-pressed={show} aria-label={t(show ? "auth.hidePassword" : "auth.showPassword")} title={t(show ? "auth.hidePassword" : "auth.showPassword")}
        onMouseDown={(e) => e.preventDefault()} onClick={() => setShow((s) => !s)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
          <path className="pw-slash" d="M4 4l16 16" />
        </svg>
      </button>
      {caps && <span className="pw-caps" role="status">{t("auth.capsOn")}</span>}
    </span>
  );
}
