"use client";
import { useActionState } from "react";
import { saveLeaveTypeAction, deleteLeaveTypeAction } from "./actions";
import { Submit } from "@/components/Submit";
import { Icon } from "@/components/Icon";
import { useT } from "@/i18n/client";

export type LeaveTypeView = { id: number; code: string; nameEn: string; nameHi: string | null; namePa: string | null; quota: number; carryMax: number; used: number };

/** One leave type as an editable row (a new one when `type` is null). Admin only; HR sees the plain table. */
export function LeaveTypeRow({ type }: { type: LeaveTypeView | null }) {
  const { t } = useT();
  const [s, action] = useActionState(saveLeaveTypeAction, undefined);
  const fid = `lt-${type?.id ?? "new"}`;
  const cell = { className: "input sm", form: fid };
  return (
    <tr className={type ? undefined : "lt-new"}>
      <td><input {...cell} name="code" defaultValue={type?.code} required maxLength={4} style={{ width: 64, textTransform: "uppercase" }} aria-label={t("leave.code")} placeholder={type ? undefined : "ML"} /></td>
      <td><input {...cell} name="nameEn" defaultValue={type?.nameEn} required style={{ width: 150 }} aria-label={t("leave.nameEn")} /></td>
      <td><input {...cell} name="nameHi" defaultValue={type?.nameHi ?? ""} style={{ width: 130 }} aria-label={t("leave.nameHi")} /></td>
      <td><input {...cell} name="namePa" defaultValue={type?.namePa ?? ""} style={{ width: 130 }} aria-label={t("leave.namePa")} /></td>
      <td className="r"><input {...cell} name="quota" type="number" min={0} max={366} step={1} defaultValue={type?.quota ?? ""} required style={{ width: 70 }} aria-label={t("leave.quota")} /></td>
      <td className="r"><input {...cell} name="carryMax" type="number" min={0} max={366} step={1} defaultValue={type?.carryMax ?? 0} required style={{ width: 70 }} aria-label={t("leave.carry")} /></td>
      <td className="t r">{type ? type.used : ""}</td>
      <td>
        <div className="row-acts">
          <form id={fid} action={action} style={{ display: "contents" }}>
            {type && <input type="hidden" name="id" value={type.id} />}
            <Submit className={type ? "btn sm" : "btn sm p"}>{type ? t("common.save") : t("leave.add")}</Submit>
          </form>
          {type && (
            <form action={deleteLeaveTypeAction} onSubmit={(e) => { if (!confirm(t("leave.deleteConfirm", { code: type.code, days: type.used }))) e.preventDefault(); }}>
              <input type="hidden" name="id" value={type.id} />
              <Submit className="btn sm danger icon-btn" aria-label={t("leave.deleteFor", { code: type.code })} title={t("leave.deleteFor", { code: type.code })}><Icon name="trash" size={15} /></Submit>
            </form>
          )}
          {s?.ok && <span className="chip" role="status">{s.ok}</span>}
          {s?.error && <span className="chip r" role="alert">{s.error}</span>}
        </div>
      </td>
    </tr>
  );
}
