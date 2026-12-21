import { prisma } from "./db";

export async function audit(
  userId: number | null,
  entity: string,
  entityId: number,
  action: "CREATE" | "UPDATE" | "DELETE",
  changes: object,
): Promise<void> {
  await prisma.auditLog.create({ data: { userId, entity, entityId, action, changes: JSON.stringify(changes) } });
}
