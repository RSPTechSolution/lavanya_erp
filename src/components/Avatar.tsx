/* eslint-disable @next/next/no-img-element -- photos come from our own route; next/image adds nothing here */
type Who = { id: number; name: string; photoAt?: Date | string | null };

export function photoUrl(u: Who) {
  return u.photoAt ? `/api/users/${u.id}/photo?v=${new Date(u.photoAt).getTime()}` : null;
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

/** Round photo, or the person's initials on the sage gradient when there is none. */
export function Avatar({ user, size = 32 }: { user: Who; size?: number }) {
  const src = photoUrl(user);
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}>
      {src ? <img src={src} alt="" width={size} height={size} /> : initials(user.name)}
    </span>
  );
}
