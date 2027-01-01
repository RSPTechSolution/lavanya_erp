/** One row as the list filters see it. `text` is everything search may match, lower-cased; `tags` are the tabs it belongs to. */
export type ListRow = { id: number; text: string; dept: string; tags: string[] };
export type ListFilter = { q: string; dept: string; tab: string };

export const PER_PAGE = [25, 50, 100] as const;

/** Every word typed must appear in the row; an empty department or the "all" tab lets every row through. */
export function matches(row: ListRow, f: ListFilter): boolean {
  if (f.dept && row.dept !== f.dept) return false;
  if (f.tab && f.tab !== "all" && !row.tags.includes(f.tab)) return false;
  const words = f.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return words.every((w) => row.text.includes(w));
}

/** The slice of `total` rows on `page` (kept in range), as 0-based [from, to). */
export function pageOf(total: number, page: number, per: number): { page: number; from: number; to: number; pages: number } {
  const pages = Math.max(1, Math.ceil(total / per));
  const p = Math.min(pages, Math.max(1, Math.floor(page) || 1));
  const from = Math.min(total, (p - 1) * per);
  return { page: p, from, to: Math.min(total, from + per), pages };
}
