"use client";
import { PasswordInput } from "@/components/PasswordInput";
import { useActionState } from "react";
import { changePassword } from "./actions";
import { LogoMark } from "@/components/Logo";
import { useT } from "@/i18n/client";

export default function ChangePasswordPage() {
  const [state, action, pending] = useActionState(changePassword, undefined);
  const { t } = useT();
  return (
    <div className="login-form" style={{ minHeight: "100vh" }}>
      <form action={action}>
        <LogoMark size={44} />
        <div><h1 style={{ fontSize: 24, margin: 0 }}>{t("auth.setNewPassword")}</h1><p className="muted" style={{ margin: "4px 0 0" }}>{t("auth.replaceStarting")}</p></div>
        {state?.error && <div className="notice err" role="alert">{state.error}</div>}
        <div className="field"><label htmlFor="current">{t("auth.currentPassword")}</label><PasswordInput id="current" name="current" autoComplete="current-password" required /></div>
        <div className="field"><label htmlFor="next">{t("auth.newPassword")}</label><PasswordInput id="next" name="next" autoComplete="new-password" minLength={8} required /></div>
        <div className="field"><label htmlFor="confirm">{t("auth.repeatPassword")}</label><PasswordInput id="confirm" name="confirm" autoComplete="new-password" minLength={8} required /></div>
        <button className="btn p" disabled={pending} aria-busy={pending} style={{ justifyContent: "center", height: 42 }}>{pending ? t("common.saving") : t("auth.saveContinue")}</button>
      </form>
    </div>
  );
}
