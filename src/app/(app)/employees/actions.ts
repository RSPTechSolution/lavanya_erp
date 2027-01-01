"use server";
import { processDeviceLogs } from "@/lib/essl/device";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getEmployeeForUser, getHrEmployeeForUser, employeeScope, scopeIds } from "@/lib/access";
import { audit } from "@/lib/audit";
import { generateHrEmployees } from "@/lib/hr/generate";
import { employeeSchema, salarySchema } from "@/lib/validation/employee";
import { getT } from "@/i18n/server";
import { saveSalary, deleteSalary } from "@/lib/payroll/salary";
import { monthIn } from "@/i18n";
import { nameFieldsFor, fillMissingNames, type NameFields } from "@/lib/names/fill";
import { removeEmployee, removeEmployees } from "@/lib/employees/remove";
import { addAdjustment } from "@/lib/leave/balance";
import { bulkSetActive, bulkSetDepartment, bulkAssignShift } from "@/lib/employees/bulk";
import { ymd } from "@/lib/format";

const NAME_KEYS = ["nameHi", "namePa", "fatherNameHi", "fatherNamePa"] as const;
/** The Hindi and Punjabi names to save: the form's where it has them, else what is stored; the app fills the gaps. */
function namesToSave(before: ({ name: string; fatherName: string | null } & NameFields) | null, data: { name: string; fatherName: string | null } & Partial<Record<keyof NameFields, string | null | undefined>>): NameFields {
  const given: Partial<NameFields> = {};
  for (const k of NAME_KEYS) given[k] = data[k] !== undefined ? data[k] : before?.[k] ?? null;
  return nameFieldsFor(before, data, given);
}

export type FormState = { error?: string; fieldErrors?: Record<string, string>; ok?: string } | undefined;

function formToObject(form: FormData) {
  const o: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string") o[k] = v;
  for (const b of ["pfEsiCovered", "pfApplicable", "esiApplicable", "active"]) o[b] = form.get(b) ? "true" : "false";
  return o;
}

/** Spells every empty Hindi and Punjabi name of the signed-in side's employees; typed names stay. */
export async function fillMissingNamesAction() {
  const user = await requireUser();
  const n = await fillMissingNames(user.role === "HR" ? "HR" : "ADMIN");
  await audit(user.id, user.role === "HR" ? "HrEmployee" : "Employee", 0, "UPDATE", { namesFilled: n });
  revalidatePath("/employees");
  redirect(`/employees?named=${n}`);
}

export async function generateEmployeesAction() {
  const user = await requireUser();
  if (user.role !== "HR") redirect("/employees");
  const r = await generateHrEmployees(user.id);
  revalidatePath("/employees");
  revalidatePath("/loans");
  revalidatePath("/");
  redirect(`/employees?generated=${r.created}&skipped=${r.skipped}&eligible=${r.totalEligible}&loans=${r.loansAdded}&closed=${r.loansClosed}&check=${encodeURIComponent(r.loansToCheck.join(", "))}`);
}

export async function saveEmployee(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const { t } = await getT();
  const id = form.get("id") ? Number(form.get("id")) : null;
  const parsed = employeeSchema.safeParse(formToObject(form));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] = i.message;
    return { error: t("common.fixFields"), fieldErrors };
  }
  const data = parsed.data;
  if (user.role === "HR") {
    data.pfEsiCovered = true;
    const dupe = await prisma.hrEmployee.findFirst({ where: { empCode: data.empCode, NOT: id ? { id } : undefined } });
    if (dupe) return { error: t("emp.codeUsed", { code: data.empCode, name: dupe.name }), fieldErrors: { empCode: t("emp.alreadyUsed") } };
    if (data.deviceUserId) {
      const d = await prisma.hrEmployee.findFirst({ where: { deviceUserId: data.deviceUserId, NOT: id ? { id } : undefined } });
      if (d) return { error: t("emp.deviceUsed", { id: data.deviceUserId, name: d.name }), fieldErrors: { deviceUserId: t("emp.alreadyUsed") } };
    }
    if (id) {
      const before = await getHrEmployeeForUser(user, id);
      Object.assign(data, namesToSave(before, data));
      await prisma.hrEmployee.update({ where: { id }, data });
      const changes: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(data)) {
        const b = (before as Record<string, unknown>)[k];
        if (String(b ?? "") !== String(v ?? "")) changes[k] = { from: b, to: v };
      }
      await audit(user.id, "HrEmployee", id, "UPDATE", changes);
      revalidatePath(`/employees/${id}`);
      revalidatePath("/employees");
      return { ok: t("common.saved") };
    }
    Object.assign(data, namesToSave(null, data));
    const e = await prisma.hrEmployee.create({ data });
    await audit(user.id, "HrEmployee", e.id, "CREATE", data);
    revalidatePath("/employees");
    redirect(`/employees/${e.id}?tab=salary`);
  }

  const dupe = await prisma.employee.findFirst({ where: { empCode: data.empCode, NOT: id ? { id } : undefined } });
  if (dupe) return { error: t("emp.codeUsed", { code: data.empCode, name: dupe.name }), fieldErrors: { empCode: t("emp.alreadyUsed") } };
  if (data.deviceUserId) {
    const d = await prisma.employee.findFirst({ where: { deviceUserId: data.deviceUserId, NOT: id ? { id } : undefined } });
    if (d) return { error: t("emp.deviceUsed", { id: data.deviceUserId, name: d.name }), fieldErrors: { deviceUserId: t("emp.alreadyUsed") } };
  }
  if (id) {
    const before = await getEmployeeForUser(user, id);
    Object.assign(data, namesToSave(before, data));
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
    return { ok: t("common.saved") };
  }
  Object.assign(data, namesToSave(null, data));
  const e = await prisma.employee.create({ data });
  await audit(user.id, "Employee", e.id, "CREATE", data);
  if (data.deviceUserId) await processDeviceLogs({ pins: [data.deviceUserId] });
  redirect(`/employees/${e.id}?tab=salary`);
}

export async function saveSalaryStructure(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const { t } = await getT();
  const employeeId = Number(form.get("employeeId"));
  const parsed = salarySchema.safeParse(Object.fromEntries(form.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (user.role === "HR") {
    await getHrEmployeeForUser(user, employeeId);
    const s = await saveSalary("HR", employeeId, parsed.data);
    await audit(user.id, "HrSalaryStructure", s.id, s.changed ? "UPDATE" : "CREATE", { hrEmployeeId: employeeId, ...parsed.data });
    revalidatePath(`/employees/${employeeId}`);
    return { ok: t("emp.salarySaved") };
  }
  await getEmployeeForUser(user, employeeId);
  const s = await saveSalary("ADMIN", employeeId, parsed.data);
  await audit(user.id, "SalaryStructure", s.id, s.changed ? "UPDATE" : "CREATE", { employeeId, ...parsed.data });
  revalidatePath(`/employees/${employeeId}`);
  return { ok: t("emp.salarySaved") };
}

export async function deleteSalaryStructure(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const { t, lang } = await getT();
  const employeeId = Number(form.get("employeeId"));
  const id = Number(form.get("salaryId"));
  const hr = user.role === "HR";
  if (hr) await getHrEmployeeForUser(user, employeeId);
  else await getEmployeeForUser(user, employeeId);
  const r = await deleteSalary(hr ? "HR" : "ADMIN", employeeId, id);
  if (!r.ok) return { error: r.months.length ? t("sal.deleteBlocked", { months: r.months.map((m) => monthIn(lang, Number(m.slice(0, 4)), Number(m.slice(5)))).join(", ") }) : t("sal.deleteGone") };
  await audit(user.id, hr ? "HrSalaryStructure" : "SalaryStructure", id, "DELETE", { employeeId });
  revalidatePath(`/employees/${employeeId}`);
  return { ok: t("sal.deleted") };
}

/** Delete an employee with all their data (Admin), or an HR copy with its HR data (HR); refused for final or locked months. */
export async function deleteEmployeeAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const { t, lang } = await getT();
  const id = Number(form.get("employeeId"));
  const hr = user.role === "HR";
  if (hr) await getHrEmployeeForUser(user, id);
  else await getEmployeeForUser(user, id);
  const r = await removeEmployee(hr ? "HR" : "ADMIN", id);
  if (!r.ok) return { error: r.reason === "closed" ? t("emp.deleteBlocked", { months: r.months.map((m) => monthIn(lang, Number(m.slice(0, 4)), Number(m.slice(5)))).join(", ") }) : t("emp.deleteGone") };
  await audit(user.id, hr ? "HrEmployee" : "Employee", id, "DELETE", { empCode: r.empCode, name: r.name });
  revalidatePath("/employees");
  revalidatePath("/attendance");
  revalidatePath("/loans");
  revalidatePath("/");
  redirect(`/employees?deleted=${encodeURIComponent(r.name)}&code=${encodeURIComponent(r.empCode)}`);
}

/** Delete the employees ticked in the list. Those a final or locked month keeps are named on the page. */
export async function deleteEmployeesAction(form: FormData) {
  const user = await requireUser();
  const hr = user.role === "HR";
  const asked = form.getAll("ids").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  // Only rows this user can see in the list.
  const ids = hr
    ? (await prisma.hrEmployee.findMany({ where: { id: { in: asked } }, select: { id: true } })).map((e) => e.id)
    : (await prisma.employee.findMany({ where: { id: { in: asked }, ...employeeScope(user) }, select: { id: true } })).map((e) => e.id);
  const r = await removeEmployees(hr ? "HR" : "ADMIN", ids);
  await audit(user.id, hr ? "HrEmployee" : "Employee", 0, "DELETE", { ids, deleted: r.deleted, kept: r.kept.map((k) => k.empCode) });
  revalidatePath("/employees");
  revalidatePath("/attendance");
  revalidatePath("/loans");
  revalidatePath("/");
  const SHOWN = 15; // a long list would make the page address too long
  const kept = r.kept.slice(0, SHOWN).map((k) => `${k.name} (${k.empCode})`).join(", ") + (r.kept.length > SHOWN ? ` +${r.kept.length - SHOWN}` : "");
  redirect(`/employees?removed=${r.deleted}${kept ? `&kept=${encodeURIComponent(kept)}` : ""}`);
}

/** Add or take away leave days for one employee, one type and one year, with a reason. HR adjusts the HR balance. */
export async function adjustLeaveAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const { t } = await getT();
  const hr = user.role === "HR";
  const id = Number(form.get("employeeId"));
  const person = hr ? await getHrEmployeeForUser(user, id) : await getEmployeeForUser(user, id);
  const leaveTypeId = Number(form.get("leaveTypeId"));
  const type = Number.isInteger(leaveTypeId) && leaveTypeId > 0 ? await prisma.leaveType.findUnique({ where: { id: leaveTypeId } }) : null;
  if (!type) return { error: t("leave.badType") };
  const year = Number(form.get("year"));
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return { error: t("leave.err.badYear") };
  const days = Number(String(form.get("days") ?? "").trim() || NaN);
  const reason = String(form.get("reason") ?? "");
  const r = await addAdjustment({ side: hr ? "HR" : "ADMIN", personId: person.id, leaveTypeId, year, days, reason, userId: user.id });
  if (!r.ok) return { error: t(`leave.err.${r.error}`) };
  await audit(user.id, "LeaveAdjustment", person.id, "CREATE", { side: hr ? "HR" : "ADMIN", leaveType: type.code, year, days, reason: reason.trim() });
  revalidatePath(`/employees/${person.id}`);
  revalidatePath("/attendance");
  return { ok: t("leave.adjusted", { days: days > 0 ? `+${days}` : String(days), code: type.code, year }) };
}

/** The bulk bar's other actions: active, inactive, department or shift for the ticked people. */
export async function bulkEmployeesAction(form: FormData) {
  const user = await requireUser();
  const hr = user.role === "HR";
  const side = hr ? "HR" : "ADMIN";
  const op = String(form.get("op") ?? "");
  const ids = await scopeIds(user, form.getAll("ids").map(Number));
  let n = 0;
  let v = "";
  if (op === "active" || op === "inactive") n = await bulkSetActive(side, ids, op === "active");
  else if (op === "department") {
    v = String(form.get("department") ?? "").trim();
    if (!v) redirect("/employees");
    n = await bulkSetDepartment(side, ids, v);
  } else if (op === "shift") {
    const shift = await prisma.shift.findUnique({ where: { id: Number(form.get("shiftId")) } });
    if (!shift) redirect("/employees");
    v = shift.name;
    n = await bulkAssignShift(side, ids, shift.id, ymd(new Date()));
  } else redirect("/employees");
  await audit(user.id, hr ? "HrEmployee" : "Employee", 0, "UPDATE", { bulk: op, value: v, ids });
  revalidatePath("/employees");
  revalidatePath("/attendance");
  revalidatePath("/");
  redirect(`/employees?bulk=${op}&n=${n}${v ? `&v=${encodeURIComponent(v)}` : ""}`);
}
