"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { audit } from "@/lib/audit";
import { deviceTime, processDeviceLogs, queueCommand, removeDevice, userUpdateCommand } from "@/lib/essl/device";

async function deviceFrom(form: FormData) {
  return prisma.device.findUniqueOrThrow({ where: { id: Number(form.get("id")) } });
}

/** Name the machine and switch receiving on or off. Switching on applies everything it sent while off. */
export async function saveDevice(form: FormData) {
  const me = await requireAdmin();
  const d = await deviceFrom(form);
  const data = { name: String(form.get("name") ?? "").trim() || null, enabled: !!form.get("enabled") };
  await prisma.device.update({ where: { id: d.id }, data });
  await audit(me.id, "Device", d.id, "UPDATE", data);
  if (data.enabled) await processDeviceLogs({ serial: d.serial });
  revalidatePath("/devices");
}

/** Ask the machine to send its punches again from a date (it keeps months of them). */
export async function pullPunches(form: FormData) {
  const me = await requireAdmin();
  const d = await deviceFrom(form);
  const from = String(form.get("from") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return;
  const c = await queueCommand(d.serial, `DATA QUERY ATTLOG StartTime=${from} 00:00:00\tEndTime=${deviceTime(new Date())}`, `Send punches since ${from}`);
  await audit(me.id, "Device", d.id, "UPDATE", { command: c.label });
  revalidatePath("/devices");
}

/** Ask the machine for the list of people enrolled on it, with names. */
export async function fetchUsers(form: FormData) {
  const me = await requireAdmin();
  const d = await deviceFrom(form);
  const c = await queueCommand(d.serial, "DATA QUERY USERINFO", "Send user list");
  await audit(me.id, "Device", d.id, "UPDATE", { command: c.label });
  revalidatePath("/devices");
}

/** Put every active employee who has a device user ID onto the machine with their name, ready for face/finger enrolment. */
export async function sendEmployees(form: FormData) {
  const me = await requireAdmin();
  const d = await deviceFrom(form);
  const emps = await prisma.employee.findMany({ where: { active: true, deviceUserId: { not: null } }, orderBy: { empCode: "asc" }, select: { deviceUserId: true, name: true } });
  for (const e of emps) await queueCommand(d.serial, userUpdateCommand(e.deviceUserId!, e.name), `Add ${e.name} (${e.deviceUserId})`);
  await audit(me.id, "Device", d.id, "UPDATE", { command: `Send ${emps.length} employees` });
  revalidatePath("/devices");
}

/** Drop commands the machine has not collected yet. */
export async function cancelQueued(form: FormData) {
  const me = await requireAdmin();
  const d = await deviceFrom(form);
  const r = await prisma.deviceCommand.updateMany({ where: { serial: d.serial, status: "QUEUED" }, data: { status: "FAILED", result: "cancelled" } });
  await audit(me.id, "Device", d.id, "UPDATE", { cancelled: r.count });
  revalidatePath("/devices");
}

/** Link a user ID from the machine to an employee (replacing any ID they had); their waiting punches are applied at once. */
export async function linkUser(form: FormData) {
  const me = await requireAdmin();
  const pin = String(form.get("pin") ?? "").trim();
  const employeeId = Number(form.get("employeeId"));
  if (!pin || !employeeId) return;
  const taken = await prisma.employee.findFirst({ where: { deviceUserId: pin } });
  if (taken) return;
  const before = await prisma.employee.findUniqueOrThrow({ where: { id: employeeId } });
  await prisma.employee.update({ where: { id: employeeId }, data: { deviceUserId: pin } });
  await audit(me.id, "Employee", employeeId, "UPDATE", { deviceUserId: { from: before.deviceUserId, to: pin } });
  await processDeviceLogs({ pins: [pin] });
  revalidatePath("/devices");
}

/** Give every active employee without a device user ID their employee code as one. */
export async function codesAsIds() {
  const me = await requireAdmin();
  const emps = await prisma.employee.findMany({ where: { active: true, OR: [{ deviceUserId: null }, { deviceUserId: "" }] } });
  const used = new Set((await prisma.employee.findMany({ where: { deviceUserId: { not: null } }, select: { deviceUserId: true } })).map((e) => e.deviceUserId));
  const pins: string[] = [];
  for (const e of emps) {
    if (used.has(e.empCode)) continue;
    await prisma.employee.update({ where: { id: e.id }, data: { deviceUserId: e.empCode } });
    await audit(me.id, "Employee", e.id, "UPDATE", { deviceUserId: { from: e.deviceUserId, to: e.empCode } });
    pins.push(e.empCode);
  }
  if (pins.length) await processDeviceLogs({ pins });
  revalidatePath("/devices");
}

/** Remove a machine (for example the test one). Optionally delete the punches it sent, outside locked months. */
export async function removeMachine(form: FormData) {
  const me = await requireAdmin();
  const d = await deviceFrom(form);
  if (!form.get("sure")) return;
  const r = await removeDevice(d.serial, !!form.get("punches"));
  await audit(me.id, "Device", d.id, "DELETE", { serial: d.serial, punchesDeleted: r.punchesDeleted });
  revalidatePath("/devices");
}
