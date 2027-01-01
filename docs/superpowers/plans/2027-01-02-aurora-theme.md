# Aurora Forge Theme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an Aurora Forge theme that an admin can switch on or off from Settings in one click. Forge Night stays the untouched default.

**Architecture:**
- The `Setting` key `ui.theme` decides the theme.
- The root layout sets `<html data-theme>`.
- All Aurora CSS is scoped to `html[data-theme="aurora"]` in its own file.

**Tech Stack:** Next.js 15 App Router, Prisma (SQLite), next/font/google, Vitest, plain CSS.

**Spec:** docs/superpowers/specs/2027-01-02-aurora-theme-design.md

## Global Constraints

- The default theme is `forge`. An unknown or empty value counts as `forge`.
- No Prisma migration.
- No change to existing Forge Night rules in `globals.css`.
- Only an Admin can change the theme, and the change is written to the audit log.
- Every new text string goes in i18n (`en`, `hi`, `pa`). The no-raw-text test must pass.
- Keep line endings: `layout.tsx` is CRLF, the messages files are LF.
- `prefers-reduced-motion: reduce` stops all Aurora motion. The global rule already does this.
- No Co-Authored-By lines in commits.

## Review Focus

- A stored value such as "Aurora" or "x" must render Forge Night, not a broken page.
- The HR role posting the theme action must be refused.
- Login page under Aurora: it must stay readable.
- Pages with no aurora-specific rules (reports, monthly register) must keep readable text and borders under Aurora.
- Switching back to Forge must leave no Aurora trace after the page reloads.

---

### Task 1: Theme setting library

**Files:** Create `src/lib/theme.ts`. Modify `src/lib/settings.ts` (add default `"ui.theme": "forge"`). Test `tests/theme.test.ts`.

**Produces:**
- `THEMES = ["forge","aurora"] as const`
- `type Theme`
- `toTheme(v: unknown): Theme`
- `getTheme(): Promise<Theme>`
- `setTheme(userId: number, value: string): Promise<Theme>`, which upserts, audits on change and returns the stored theme.

- [ ] Test `toTheme("aurora") === "aurora"`, and that `toTheme("Aurora" | "x" | "" | undefined) === "forge"`.
- [ ] Test `setTheme(admin.id, "aurora")`: `getTheme()` becomes "aurora" and there is an audit row with entity "Setting". Then `setTheme(id, "bad")` makes it "forge". Clean up the Setting row in `finally`.
- [ ] Run and watch it fail, implement, watch it pass, commit.

### Task 2: Wire layout and Settings

**Files:** Modify:
- `src/app/layout.tsx`: `data-theme`, plus Sora and JetBrains Mono with `preload: false` as `--font-sora` / `--font-jbm`.
- `src/app/(app)/settings/page.tsx`: a Theme section with 2 submit cards and a `saveTheme` action (requireAdmin, setTheme, revalidatePath("/", "layout")).
- `src/i18n/messages/admin.ts`: the keys `set.theme`, `set.themeHint`, `set.themeForge`, `set.themeForgeSub`, `set.themeAurora`, `set.themeAuroraSub`, `set.themeOn`.
- `src/app/globals.css`: append only the `.theme-pick` card styles.

- [ ] Run tsc, eslint, and the i18n and no-raw-text tests. Commit.

### Task 3: Aurora CSS

**Files:** Create `src/app/theme-aurora.css`, imported in `layout.tsx` after `globals.css`.

The file covers:
- variables;
- the body ground plus the `body::before` / `::after` drifting glow;
- the rail as glass;
- nav `.on`, `.btn.p`, `.lv-pg.on`, `.lv-pill`, `.tabs a.on`, `.lang-switch .on`;
- cards and panels with hover glow;
- tables;
- `.bulk-bar.multi`, toasts, the route bar, inputs' focus ring and the login art;
- headings in Sora, numbers in JetBrains Mono.

- [ ] Build, run the browser check on Dashboard, Attendance, Employees, Payroll, Settings and Login in both themes, with no sideways scroll at 1366. Commit.

### Final checks (before PR)

- Suite, tsc, eslint and `next build` all green.
- 0 co-author lines.
- No line-ending churn.
- One-click switch back verified in the browser.
