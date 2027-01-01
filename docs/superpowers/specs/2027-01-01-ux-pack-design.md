# UX pack: Attendance screen, bulk actions, animations — design

Date: 2027-01-01 · Branch: `feat/ux-pack` (one PR per part)

## Why

The client uses the Attendance and Employees screens every day on a laptop. Today:
- the Attendance row is too wide for a laptop and is cluttered ("set by hand" and long inputs);
- finding a person means scrolling: Attendance has no search, and no screen has pages;
- tasks that touch many people (a shift change, a holiday, a machine that was off) are done one row at a time.

The owner also wants the app to look impressive when the client sees it. What success looks like: the client finds a person in two keystrokes, fixes a day for 30 people in one action, and enjoys using the screens — **with nothing that works today breaking**.

## Goals

**Part 1 — Attendance screen (and the same list tools on Employees)**
1. Remove the "set by hand" text from the Result column.
2. Compact row that fits a 1366 px laptop with no sideways scroll.
3. Instant search (name, code, department).
4. Department chips.
5. More status tabs: Absent, Late, On leave.
6. Pagination.
7. A "Saved ✓" toast.
8. Keyboard shortcuts.
9. Filters remembered.

**Part 2 — Bulk actions**
- **Employees:** Active/Inactive, change Department, **Assign shift**, export the selected rows to Excel, and the existing Delete.
- **Attendance:** mark the selected rows with any status or leave type; Add leave for a date range; set back to "From punches".
- **Payroll run:** a PDF of the salary slips of the selected rows.

**Part 3 — Animations and dashboard**
- A dashboard card: "On leave today".
- Motion that makes the app feel alive and premium.

## Non-goals

- No change to the client sheets, PDFs or Excel layouts.
- No new leave, payroll or punch rules.
- No new npm dependency.

## Anti-goals (failure even if it "works")

- Any existing flow breaks: saving a row, Add leave, locked months, HR/Admin split, AutoRefresh, imports, sheets.
- Typed but unsaved values in a row are lost when someone searches, filters or changes page.
- Animation that slows the screen, moves the layout while someone is typing, or plays for someone whose system is set to reduce motion.
- Machine punch data is deleted.

## Constraints

- Admin and HR each work on their own tables, as today: Employee/AttendanceDay for Admin, Hr* for HR. `employeeScope` applies to Admin users who are not admins.
- A LOCKED month refuses every change, bulk changes included, with the existing message.
- All text goes through i18n (en/hi/pa). The no-raw-text and i18n tests must pass.
- Forge Night theme: reuse its tokens and the existing `@keyframes`. Every animation sits inside a `prefers-reduced-motion` guard.
- Keep each file's existing line endings (CRLF or LF).
- The full test suite, tsc, eslint and `next build` stay green, and every part is checked in the browser on a test db copy.

## Approaches (for search and pagination)

- **A. In the browser (chosen).** The server sends every row for the day, as it does now. A small client list hides the rows that do not match the search, chips, tab or page.
  - Instant, with no reload.
  - Rows stay mounted (hidden, not removed), so unsaved typing survives filtering.
  - Tab counts update live.
  - Fine for this factory's size: tens to a few hundred people.
- **B. On the server (rejected).** Search, tab and page go in the URL and the server filters.
  - Each keystroke or page change reloads the page and throws away unsaved typing in other rows.
  - It also feels slow.
- **C. Hybrid (rejected).** Server pages plus client search. It is more complex for no gain at this size.

Filters are kept in the URL (`q`, `dept`, `show`, `page`, `per`) so Back, refresh and AutoRefresh keep them. The last choice is also saved in `localStorage`, so opening the page again restores it.

## Part 1 — Attendance screen

Row on a laptop:

```
☐  LI001 Shankar Prasad        [09:02]–[18:10]   8h 38m   Paid leave · SL      [SL · 5 left ▾]  [🗓] [✎•] [Save]
   Production · ☾ Night
```

- **Columns:**
  - Code and name are merged: a small code chip, the name, and the department/shift line under it.
  - In and Out sit in one column: two narrow time inputs joined by an en dash.
  - Worked, then Result (chips only), then Set status.
  - Actions are icon buttons with a tooltip and an aria-label:
    - Add leave (calendar icon): opens the existing range form.
    - Note (pencil icon): opens a small popover with the note input. A dot shows when a note exists.
    - Save.
- **Narrow screens:** below 1100 px the row wraps to two lines (identity and result, then inputs and actions), with no sideways scroll.
- **"Set by hand" is removed.** The dropdown already shows a manual status.
- **Toolbar** above the table:
  - Search box: focused by `/`, cleared by `Esc`; matches name, code and department in the screen's language and in English.
  - Department chips with counts.
  - Tabs: All · Needs attention · Missed punch · Absent · Late · On leave, each with a live count.
- **Pagination footer:** "1–25 of 70", ← 1 2 3 →, and rows per page 25/50/100 (default 25). Page 1 resets when a filter changes.
- **Empty result:** "No one matches 'xyz'" with a Clear filters button.
- **Save:** a success shows a toast at the bottom right, "Saved · Shankar Prasad", for 2.5 s; the row glows briefly. An error stays inline on the row, as today.
- **Keyboard:**
  - `/` focuses search.
  - `Alt+←` / `Alt+→` go to the previous or next day; they do nothing while typing in an input.
  - `Enter` inside a row's input saves that row, as the form does today.
- **Employees page:** gets the same search, department chips and pagination through the same list component. Its server `q` search keeps working for old links.

## Part 2 — Bulk actions

- **Where the controls live:**
  - A checkbox column and a header Select all on Employees (already there), Attendance, and the payroll run's slip list.
  - Select all ticks the rows on the current page, and the bar then offers "Select all 70 that match".
  - The existing bulk bar slides up and holds the actions for that screen.
- **Employees:**
  - Set Active / Inactive.
  - Department: pick an existing one or type a new one.
  - **Assign shift** from the Shift list.
  - Export the selected rows (xlsx, the same columns as the list).
  - Delete (existing).
  - Every action asks to confirm with the count, and writes an audit entry.
- **Attendance, for the selected rows on the chosen day:**
  - "Mark as" any status, or a leave type (full or half day).
  - Add leave over a date range: the same rules as the row's Add leave.
  - "From punches" (undo).
  - **User decision (b):** applies to every selected person, even if they punched that day. The day's In/Out and the worked, late and OT figures are cleared and the status is set by hand.
  - Machine punches are **not** deleted, so choosing "From punches" later brings the times back.
  - Leave with no balance left becomes Absent, as today.
  - A locked month is refused.
  - The result is one toast, e.g. "28 marked Present · 2 Absent (no CL left)".
- **Payroll run:** a "Slips of selected" button gives one PDF with only those slips, built by the existing slips code with an id filter.

## Part 3 — Animations and dashboard

- **Dashboard "On leave today" card:**
  - Shows the count and names with type chips (CL, SL, …).
  - Links to Attendance for today with the On leave tab open.
  - Shows a quiet empty state when no one is on leave.
- **Motion:** CSS, plus tiny hooks for count-up and toasts. Only transform and opacity are animated, each animation lasts at most about 400 ms, and none plays while the user types.
  - Table rows rise in with a stagger on first load (first 20 rows only).
  - Tab counts and dashboard KPIs count up.
  - The tab indicator is a pill that slides to the chosen tab.
  - The bulk bar slides up and its counter ticks.
  - Toasts slide in; a success carries a small ember spark from the existing `spark` keyframe.
  - A saved row gets a short ember glow.
  - Date change: rows cross-fade, and a skeleton shimmer shows while loading.
  - Buttons and chips get press and hover feedback.

## Left to the builder

- Exact icons from `Icon.tsx`, spacing and the toast stack markup.
- Where the shared list, toast and bulk-bar components live under `src/components`.
- How to extend the save actions to take many ids: new server actions that reuse the single-row logic in one transaction.
- The test split. Expected coverage:
  - the pure filter and paging helpers;
  - each bulk server action, including the locked month, HR/Admin scope, "no balance → Absent", and "punches kept, From punches restores";
  - i18n keys.
