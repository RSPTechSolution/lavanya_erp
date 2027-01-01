"use client";
import { keepValues } from "@/components/keepForm";
import { BusyButton } from "@/components/Submit";
import { useActionState } from "react";
import { createUser } from "./actions";
import { useT } from "@/i18n/client";

export function UserForm() {
  const [state, action, pending] = useActionState(createUser, undefined);
  const { t } = useT();
  return (
    <form key={state?.ok} onSubmit={keepValues(action)} className="panel-b" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {state?.error && <div className="notice err">{state.error}</div>}
      {state?.ok && <div className="notice">{state.ok}</div>}
      <div className="field"><label htmlFor="u-name">{t("users.fullName")}</label><input className="input" id="u-name" name="name" required /></div>
      <div className="field"><label htmlFor="u-username">{t("auth.username")}</label><input className="input" id="u-username" name="username" required /></div>
      <div className="field"><label htmlFor="u-pass">{t("users.startingPassword")}</label><input className="input" id="u-pass" name="password" type="text" minLength={8} required /></div>
      <div className="field"><label htmlFor="u-role">{t("users.role")}</label>
        <select className="select" id="u-role" name="role" defaultValue="HR"><option value="HR">{t("users.roleHr")}</option><option value="ADMIN">{t("users.roleAdmin")}</option></select></div>
      <BusyButton className="btn p" pending={pending} style={{ justifyContent: "center" }}>{pending ? t("users.adding") : t("users.add")}</BusyButton>
    </form>
  );
}
