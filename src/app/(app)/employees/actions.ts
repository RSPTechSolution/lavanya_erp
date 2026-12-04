"use server";
import { processDeviceLogs } from "@/lib/essl/device";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getEmployeeForUser } from "@/lib/access";
import { audit } from "@/lib/audit";
import { employeeSchema, salarySchema } from "@/lib/validation/employee";

export type FormState = { error?: string; fieldErrors?: Record<string, string>; ok?: string } | undefined;

function formToObject(form: FormData) {
  const o: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string") o[k] = v;
  for (const b of ["pfEsiCovered", "pfApplicable", "esiApplicable", "active"]) o[b] = form.get(b) ? "true" : "false";
  return o;
}

export async function saveEmployee(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const id = form.get("id") ? Number(form.get("id")) : null;
  const parsed = employeeSchema.safeParse(formToObject(form));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] = i.message;
    return { error: "Some fields need fixing.", fieldErrors };
  }
  const data = parsed.data;
  if (user.role === "HR") data.pfEsiCovered = true; // HR only manages covered employees
  const dupe = await prisma.employee.findFirst({ where: { empCode: data.empCode, NOT: id ? { id } : undefined } });
  if (dupe) return { error: `Employee code ${data.empCode} is already used by ${dupe.name}.`, fieldErrors: { empCode: "Already used" } };
  if (data.deviceUserId) {
    const d = await prisma.employee.findFirst({ where: { deviceUserId: data.deviceUserId, NOT: id ? { id } : undefined } });
    if (d) return { error: `Device user ID ${data.deviceUserId} already belongs to ${d.name}.`, fieldErrors: { deviceUserId: "Already used" } };
  }
  if (id) {
    const before = await getEmployeeForUser(user, id);
    await prisma.employee.update({ where: { id }, data });
    const changes: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      const b = (before as Record<string, unknown>)[k];
      if (String(b ?? "") !== String(v ?? "")) changes[k] = { from: b, to: v };
    }
    await audit(user.id, "Employee", id, "UPDATE", changes);
    // punches the machine sent for this ID before it was linked are applied now
    if (data.deviceUserId) await processDeviceLogs({ pins: [data.deviceUserId] });
    revalidatePath(`/employees/${id}`);
    return { ok: "Saved." };
  }
  const e = await prisma.employee.create({ data });
  await audit(user.id, "Employee", e.id, "CREATE", data);
  if (data.deviceUserId) await processDeviceLogs({ pins: [data.deviceUserId] });
  redirect(`/employees/${e.id}?tab=salary`);
}

export async function saveSalaryStructure(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const employeeId = Number(form.get("employeeId"));
  await getEmployeeForUser(user, employeeId);
  const parsed = salarySchema.safeParse(Object.fromEntries(form.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const s = await prisma.salaryStructure.create({ data: { employeeId, ...parsed.data } });
  await audit(user.id, "SalaryStructure", s.id, "CREATE", { employeeId, ...parsed.data });
  revalidatePath(`/employees/${employeeId}`);
  return { ok: "New salary saved. It applies from the date you chose; earlier months keep the old salary." };
}
