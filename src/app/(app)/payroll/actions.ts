"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser, ForbiddenError } from "@/lib/session";
import { createOrRefreshRun, finalizeRun, reopenRun, lockRun, unlockRun, setOtherDeduction, RunStateError } from "@/lib/payroll/run";
import { setEmiSkip } from "@/lib/payroll/skip";
import { createOrRefreshHrRun, finalizeHrRun, reopenHrRun, lockHrRun, unlockHrRun, setHrOtherDeduction } from "@/lib/hr/payroll";
import { MonthLockedError } from "@/lib/payroll/lock";

function friendly(e: unknown): string {
  if (e instanceof RunStateError || e instanceof MonthLockedError || e instanceof ForbiddenError) return e.message;
  throw e;
}

export async function runMonth(form: FormData) {
  const user = await requireUser();
  const [y, m] = String(form.get("month")).split("-").map(Number);
  let id: number;
  try {
    id = (user.role === "HR" ? await createOrRefreshHrRun(y, m, user) : await createOrRefreshRun(y, m, user)).id;
  } catch (e) {
    redirect(`/payroll?error=${encodeURIComponent(friendly(e))}`);
  }
  redirect(`/payroll/${id}`);
}

async function act(form: FormData, fn: (id: number, u: Awaited<ReturnType<typeof requireUser>>) => Promise<unknown>) {
  const user = await requireUser();
  const id = Number(form.get("runId"));
  let msg = "";
  try {
    await fn(id, user);
  } catch (e) {
    msg = friendly(e);
  }
  revalidatePath(`/payroll/${id}`);
  redirect(`/payroll/${id}${msg ? `?error=${encodeURIComponent(msg)}` : ""}`);
}

export async function recalc(form: FormData) {
  await act(form, async (id, u) => {
    const { prisma } = await import("@/lib/db");
    if (u.role === "HR") {
      const r = await prisma.hrPayrollRun.findUniqueOrThrow({ where: { id } });
      await createOrRefreshHrRun(r.year, r.month, u);
      return;
    }
    const r = await prisma.payrollRun.findUniqueOrThrow({ where: { id } });
    await createOrRefreshRun(r.year, r.month, u);
  });
}
export async function finalize(form: FormData) {
  await act(form, (id, u) => (u.role === "HR" ? finalizeHrRun(id, u) : finalizeRun(id, u)));
}
export async function reopen(form: FormData) {
  await act(form, (id, u) => (u.role === "HR" ? reopenHrRun(id, u) : reopenRun(id, u)));
}
export async function lock(form: FormData) {
  await act(form, (id, u) => (u.role === "HR" ? lockHrRun(id, u) : lockRun(id, u)));
}
export async function otherDeduction(form: FormData) {
  await act(form, (id, u) => {
    const empId = Number(form.get("employeeId"));
    const amt = Math.max(0, Math.round(Number(form.get("amount")) || 0));
    return u.role === "HR" ? setHrOtherDeduction(id, empId, amt, u) : setOtherDeduction(id, empId, amt, u);
  });
}
export async function unlock(form: FormData) {
  await act(form, (id, u) => (u.role === "HR" ? unlockHrRun : unlockRun)(id, u, String(form.get("reason") ?? "")));
}
/** Skip ("1") or restore ("0") one loan's EMI for the run's month. The side (admin or HR loans) comes from the user. */
export async function skipEmi(form: FormData) {
  await act(form, (_id, u) =>
    setEmiSkip({ loanId: Number(form.get("loanId")), month: String(form.get("month")), skip: form.get("skip") === "1" }, u),
  );
}
