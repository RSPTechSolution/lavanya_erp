import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import { decodePhoto, parseProfile, updateProfile, MAX_PHOTO_BYTES } from "@/lib/profile";

const png1x1 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

async function user(username: string, role: "ADMIN" | "HR" = "HR") {
  return prisma.user.create({ data: { name: username, username, role, passwordHash: "x" } });
}

describe("parseProfile", () => {
  it("trims, keeps optional fields empty as null, and accepts a 10-digit mobile", () => {
    const r = parseProfile({ name: "  Neha Sharma ", email: "", mobile: "98765 43210", designation: " HR Executive " });
    expect(r).toEqual({ ok: true, data: { name: "Neha Sharma", email: null, mobile: "9876543210", designation: "HR Executive" } });
  });

  it("rejects an empty name, a bad email and a short mobile, field by field", () => {
    const r = parseProfile({ name: " ", email: "neha@", mobile: "12345", designation: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.fieldErrors).sort()).toEqual(["email", "mobile", "name"]);
  });
});

describe("decodePhoto", () => {
  it("reads a PNG data URL into bytes and type", () => {
    const p = decodePhoto(png1x1);
    expect(p.ok).toBe(true);
    if (p.ok) {
      expect(p.type).toBe("image/png");
      expect(p.bytes[0]).toBe(0x89);
    }
  });

  it("refuses SVG and other types, since they could carry script", () => {
    expect(decodePhoto("data:image/svg+xml;base64,PHN2Zy8+").ok).toBe(false);
    expect(decodePhoto("data:text/html;base64,PGI+").ok).toBe(false);
    expect(decodePhoto("not a data url").ok).toBe(false);
  });

  it("refuses bytes whose signature is not the type claimed", () => {
    expect(decodePhoto("data:image/jpeg;base64," + Buffer.from("hello").toString("base64")).ok).toBe(false);
  });

  it("refuses a photo over the size limit", () => {
    const big = Buffer.alloc(MAX_PHOTO_BYTES + 1);
    big.set([0x89, 0x50, 0x4e, 0x47], 0);
    expect(decodePhoto("data:image/png;base64," + big.toString("base64")).ok).toBe(false);
  });
});

describe("updateProfile", () => {
  it("lets a user change their own details and photo", async () => {
    const u = await user("self1");
    const r = await updateProfile(u.id, u.id, { name: "Self One", email: "s@x.in", mobile: "9876543210", designation: "HR", photo: png1x1 });
    expect(r.ok).toBe(true);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(after.name).toBe("Self One");
    expect(after.photoType).toBe("image/png");
    expect(after.photoAt).not.toBeNull();
  });

  it("keeps the photo when none is sent, and removes it when asked", async () => {
    const u = await user("self2");
    await updateProfile(u.id, u.id, { name: "A", photo: png1x1 });
    await updateProfile(u.id, u.id, { name: "B" });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).photo).not.toBeNull();
    await updateProfile(u.id, u.id, { name: "B", removePhoto: "on" });
    const after = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(after.photo).toBeNull();
    expect(after.photoType).toBeNull();
  });

  it("lets an admin edit another user, but not HR", async () => {
    const admin = await user("adm1", "ADMIN");
    const hr = await user("hr1");
    const other = await user("other1");
    expect((await updateProfile(admin.id, other.id, { name: "Changed by admin" })).ok).toBe(true);
    expect((await updateProfile(hr.id, other.id, { name: "Changed by HR" })).ok).toBe(false);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: other.id } })).name).toBe("Changed by admin");
  });

  it("writes an audit entry without the photo bytes", async () => {
    const u = await user("self3");
    await updateProfile(u.id, u.id, { name: "Audited", photo: png1x1 });
    const log = await prisma.auditLog.findFirstOrThrow({ where: { entity: "User", entityId: u.id }, orderBy: { id: "desc" } });
    expect(log.changes).toContain("Audited");
    expect(log.changes).not.toContain("iVBOR");
  });
});

describe("changeOwnPassword", () => {
  it("checks the current password, length and match, then saves and clears the must-change flag", async () => {
    const { changeOwnPassword, hashPassword, verifyPassword } = await import("@/lib/password");
    const u = await prisma.user.create({ data: { name: "pw", username: "pw1", role: "HR", passwordHash: await hashPassword("oldpass123"), mustChangePassword: true } });
    expect(await changeOwnPassword(u.id, "wrong", "newpass123", "newpass123")).toBe("Current password is wrong.");
    expect(await changeOwnPassword(u.id, "oldpass123", "short", "short")).toMatch(/8 characters/);
    expect(await changeOwnPassword(u.id, "oldpass123", "newpass123", "newpass124")).toMatch(/don't match/);
    expect(await changeOwnPassword(u.id, "oldpass123", "oldpass123", "oldpass123")).toMatch(/different/);
    expect(await changeOwnPassword(u.id, "oldpass123", "newpass123", "newpass123")).toBeNull();
    const after = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(await verifyPassword("newpass123", after.passwordHash)).toBe(true);
    expect(after.mustChangePassword).toBe(false);
  });
});
