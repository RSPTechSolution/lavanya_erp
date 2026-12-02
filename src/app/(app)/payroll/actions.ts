"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { createOrRefreshRun, finalizeRun, reopenRun, lockRun, setOtherDeduction, RunStateError } from "@/lib/payroll/run";
import { MonthLockedError } from "@/lib/payroll/lock";
import { ForbiddenError } from "@/lib/session";

function friendly(e: unknown): string {
  if (e instanceof RunStateError || e instanceof MonthLockedError || e instanceof ForbiddenError) return e.message;
  throw e;
}

export async function runMonth(form: FormData) {
  const user = await requireUser();
  const [y, m] = String(form.get("month")).split("-").map(Number);
  let id: number;
  try {
    id = (await createOrRefreshRun(y, m, user)).id;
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
    const r = await prisma.payrollRun.findUniqueOrThrow({ where: { id } });
    await createOrRefreshRun(r.year, r.month, u);
  });
}
export async function finalize(form: FormData) { await act(form, finalizeRun); }
export async function reopen(form: FormData) { await act(form, reopenRun); }
export async function lock(form: FormData) { await act(form, lockRun); }
export async function otherDeduction(form: FormData) {
  await act(form, (id, u) => setOtherDeduction(id, Number(form.get("employeeId")), Math.max(0, Math.round(Number(form.get("amount")) || 0)), u));
}
