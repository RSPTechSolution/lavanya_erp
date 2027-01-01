"use client";
import { useActionState } from "react";
import { deleteEmployeeAction } from "./actions";
import { Submit } from "@/components/Submit";
import { Icon } from "@/components/Icon";
import { useT } from "@/i18n/client";

/**
 * Delete an employee with all their data. Asks first, naming the person and what goes with them; says why
 * when a final or locked month keeps them. `compact` is the list row's icon button.
 */
export function DeleteEmployee({ employeeId, name, code, hr, compact }: { employeeId: number; name: string; code: string; hr: boolean; compact?: boolean }) {
  const [s, action] = useActionState(deleteEmployeeAction, undefined);
  const { t } = useT();
  const label = t("emp.deleteShort", { name });
  return (
    <form action={action} className={compact ? "del-emp compact" : "del-emp"} onSubmit={(e) => { if (!confirm(t(hr ? "emp.deleteConfirmHr" : "emp.deleteConfirm", { name, code }))) e.preventDefault(); }}>
      <input type="hidden" name="employeeId" value={employeeId} />
      {compact
        ? <Submit className="btn sm danger icon-btn" aria-label={label} title={label}><Icon name="trash" size={15} /></Submit>
        : <Submit className="btn danger"><Icon name="trash" size={16} /> {t("emp.delete")}</Submit>}
      {s?.error && <div className="notice err" role="alert">{s.error}</div>}
    </form>
  );
}
