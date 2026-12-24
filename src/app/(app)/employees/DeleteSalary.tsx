"use client";
import { useActionState } from "react";
import { deleteSalaryStructure } from "./actions";
import { Submit } from "@/components/Submit";
import { useT } from "@/i18n/client";

/** One salary line's Delete button: asks first, then says why if the line has to stay. */
export function DeleteSalary({ employeeId, salaryId, from }: { employeeId: number; salaryId: number; from: string }) {
  const [s, action] = useActionState(deleteSalaryStructure, undefined);
  const { t } = useT();
  return (
    <form action={action} onSubmit={(e) => { if (!confirm(t("sal.deleteConfirm", { date: from }))) e.preventDefault(); }}>
      <input type="hidden" name="employeeId" value={employeeId} />
      <input type="hidden" name="salaryId" value={salaryId} />
      <Submit className="btn sm danger">{t("sal.delete")}</Submit>
      {s?.error && <div className="notice err" role="alert" style={{ marginTop: 6, marginLeft: "auto", maxWidth: 320, textAlign: "left", whiteSpace: "normal" }}>{s.error}</div>}
    </form>
  );
}
