import { prisma } from "./db";
import { audit } from "./audit";

/** The browser shrinks photos to 256 px before upload, so a real one is ~20–60 KB. */
export const MAX_PHOTO_BYTES = 400 * 1024;

export type ProfileData = { name: string; email: string | null; mobile: string | null; designation: string | null };
type Fields = Record<string, string | undefined>;

const opt = (v: string | undefined) => (v ?? "").trim() || null;

export function parseProfile(f: Fields): { ok: true; data: ProfileData } | { ok: false; fieldErrors: Record<string, string> } {
  const fieldErrors: Record<string, string> = {};
  const name = (f.name ?? "").trim().replace(/\s+/g, " ");
  if (!name) fieldErrors.name = "Enter a name";
  else if (name.length > 80) fieldErrors.name = "Keep it under 80 characters";
  const email = opt(f.email);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fieldErrors.email = "Check the email address";
  const digits = (f.mobile ?? "").replace(/[\s-]/g, "").replace(/^\+?91(?=\d{10}$)/, "");
  const mobile = digits || null;
  if (mobile && !/^\d{10}$/.test(mobile)) fieldErrors.mobile = "Mobile needs 10 digits";
  const designation = opt(f.designation);
  if (designation && designation.length > 60) fieldErrors.designation = "Keep it under 60 characters";
  if (Object.keys(fieldErrors).length) return { ok: false, fieldErrors };
  return { ok: true, data: { name, email, mobile, designation } };
}

// Raster types only: an SVG "photo" could carry script.
const SIGNATURES: Record<string, (b: Buffer) => boolean> = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8,
  "image/png": (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  "image/webp": (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
};

export function decodePhoto(dataUrl: string): { ok: true; bytes: Buffer; type: string } | { ok: false; error: string } {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!m) return { ok: false, error: "Use a JPG, PNG or WebP photo." };
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length > MAX_PHOTO_BYTES) return { ok: false, error: "That photo is too large. Try a smaller one." };
  if (!SIGNATURES[m[1]](bytes)) return { ok: false, error: "That file is not a readable photo." };
  return { ok: true, bytes, type: m[1] };
}

export type ProfileResult = { ok: true } | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Change a user's details and photo. Anyone may edit themselves; only an admin may edit someone else. */
export async function updateProfile(actorId: number, targetId: number, f: Fields & { photo?: string; removePhoto?: string }): Promise<ProfileResult> {
  if (actorId !== targetId) {
    const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { role: true, active: true } });
    if (!actor?.active || actor.role !== "ADMIN") return { ok: false, error: "Only an admin can change someone else's profile." };
  }
  const parsed = parseProfile(f);
  if (!parsed.ok) return { ok: false, error: "Some fields need fixing.", fieldErrors: parsed.fieldErrors };

  let photo: { photo: Uint8Array<ArrayBuffer> | null; photoType: string | null; photoAt: Date } | undefined;
  if (f.removePhoto) photo = { photo: null, photoType: null, photoAt: new Date() };
  else if (f.photo) {
    const p = decodePhoto(f.photo);
    if (!p.ok) return { ok: false, error: p.error, fieldErrors: { photo: p.error } };
    photo = { photo: Uint8Array.from(p.bytes), photoType: p.type, photoAt: new Date() };
  }

  const before = await prisma.user.findUniqueOrThrow({ where: { id: targetId }, select: { name: true, email: true, mobile: true, designation: true } });
  await prisma.user.update({ where: { id: targetId }, data: { ...parsed.data, ...photo } });
  const changes: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(parsed.data)) {
    const b = before[k as keyof typeof before];
    if ((b ?? null) !== v) changes[k] = { from: b, to: v };
  }
  if (photo) changes.photo = photo.photo ? "changed" : "removed";
  if (Object.keys(changes).length) await audit(actorId, "User", targetId, "UPDATE", changes);
  return { ok: true };
}
