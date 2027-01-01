# Leave Types, Quotas and Balances Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Leave types with yearly quotas and carry-forward, per-side balances counted from attendance days, leave marking on the attendance page, a Leave tab, a Leave Register, and every sheet showing the type.

**Architecture:**
- `AttendanceDay` and `HrAttendanceDay` carry a nullable `leaveTypeId`.
- The balance is always computed from the days plus `LeaveAdjustment` rows; nothing else stores it.
- `src/lib/leave/` holds the logic (types, balance, marking, register). Pages and sheets call it.

**Tech Stack:** Next.js 15 App Router, React 19, Prisma 6 + SQLite, Vitest, ExcelJS / pdfkit via `src/lib/reports/grid.ts`.

**Spec:** `docs/superpowers/specs/2027-01-01-leave-management-design.md`

## Global Constraints

- Every user-facing word goes in `src/i18n/messages/*.ts` as `{ en, hi, pa }`. No raw English in `.tsx` (a test enforces it).
- Day codes stay English (CL, SL, EL, L, HD …).
- Leave type names: `nameEn`, with `nameHi`/`namePa` falling back to English.
- Calendar year: 1 January – 31 December.
- Pro-rata: `round(quota × monthsFromJoiningMonthToDec / 12)`.
- Opening: `min(previous closing, carryMax)`; the first year's opening is 0.
- `side` is `"ADMIN" | "HR"`. HR counts the merged HR days (`getHrAttendanceDays`).
- Final or locked months refuse edits (`assertMonthOpen`); the user unlocks first.
- Deleting a type sets `leaveTypeId` to null (the day stays `L`, paid). No salary changes.
- All leave is paid; there is no unpaid type.
- An HD day with a leave type is paid in full: 0.5 present + 0.5 paid leave.
- Client-format sheets keep their layout:
  - Monthly Performance keeps one Leave column.
  - Muster Roll: the CL column counts leave with code CL; the EL column counts all other leave.
- Migrations are made against a scratch db only (`DATABASE_URL=file:$TEMP/mig.db`), never `prisma migrate dev` on a real db. Don't run `prisma format`.
- Edit files keeping their existing line endings.
- Commits carry no Co-Authored-By line.

## Review Focus

- A range that crosses a year boundary (28 Dec – 3 Jan): each day must be charged to its own year's balance. Test in Task 4.
- The same day re-marked with the same type must not be refused as "no balance" (its own 1 day counts back). Test in Task 4.
- An employee who joined after the year asked for: quota 0, no negative carry. Test in Task 2.
- HR balance when HR has overridden an Admin leave day to P: that day must not count for HR. Test in Task 2.
- A quota cut below what was taken: the balance shows negative, and a further mark is refused. Test in Task 4.

---

### Task 1: Schema, seed and leave type CRUD

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20270101090000_leave_types/migration.sql` (generated on a scratch db, then the seed INSERTs appended by hand)
- Create: `src/lib/leave/types.ts`
- Test: `tests/leave-types.test.ts`

**Interfaces:**
- Produces:
  - `model LeaveType { id, code @unique, nameEn, nameHi?, namePa?, quota Int @default(0), carryMax Int @default(0), sort Int @default(0) }`
  - `leaveTypeId Int?` (relation with `onDelete: SetNull`, plus an index) on `AttendanceDay` and `HrAttendanceDay`
  - `model LeaveAdjustment { id, side String, employeeId Int?, hrEmployeeId Int?, leaveTypeId Int, year Int, days Float, reason String, userId Int, createdAt }`, with cascade to Employee, HrEmployee and LeaveType
  - In `src/lib/leave/types.ts`:
    - `type LeaveTypeRow = { id: number; code: string; nameEn: string; nameHi: string | null; namePa: string | null; quota: number; carryMax: number; sort: number }`
    - `listLeaveTypes(): Promise<LeaveTypeRow[]>`, ordered by sort, then code
    - `saveLeaveType(input: { id?: number; code: string; nameEn: string; nameHi?: string; namePa?: string; quota: number; carryMax: number }): Promise<{ ok: true; id: number } | { ok: false; error: "badCode" | "reservedCode" | "codeTaken" | "badNumber" | "noName" }>`
    - `leaveTypeUsage(id: number): Promise<number>`, the days using it on both sides
    - `deleteLeaveType(id: number): Promise<{ days: number }>`
    - `leaveName(t: Pick<LeaveTypeRow, "nameEn" | "nameHi" | "namePa">, lang: Lang): string`

- [ ] **Step 1: Write failing tests** in `tests/leave-types.test.ts`:
  - the seed exists: `listLeaveTypes()` has codes `["CL","SL","EL"]` with quotas `[7,6,0]`
  - `saveLeaveType({code:"ml", …})` stores `"ML"` (upper-cased)
  - `code:"HD"` gives `reservedCode`; `"ABCDE"` and `"C1"` give `badCode`; a duplicate gives `codeTaken`; `quota:-1` and `quota:2.5` give `badNumber`; an empty `nameEn` gives `noName`
  - update changes the quota
  - `deleteLeaveType`:
    - on a type used by one AttendanceDay (status L) and one HrAttendanceDay returns `{days:2}`
    - both rows still exist with status `L` and `leaveTypeId` null
    - the type's LeaveAdjustment rows are gone
  - `leaveName({nameEn:"Casual Leave", nameHi:null, namePa:"ਅਚਨਚੇਤ"}, "hi")` returns `"Casual Leave"`
- [ ] **Step 2: Run** `npx vitest run tests/leave-types.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Make the migration.**
  - Edit the schema.
  - Run `DATABASE_URL="file:$TEMP/mig.db" npx prisma migrate dev --create-only --name leave_types` after `migrate deploy` on that scratch db.
  - Rename the folder to `20270101090000_leave_types`.
  - Append the seed: `INSERT INTO "LeaveType" (code,nameEn,nameHi,namePa,quota,carryMax,sort) VALUES ('CL','Casual Leave','आकस्मिक अवकाश','ਅਚਨਚੇਤ ਛੁੱਟੀ',7,0,1),('SL','Sick Leave','बीमारी अवकाश','ਬੀਮਾਰੀ ਛੁੱਟੀ',6,0,2),('EL','Earned Leave','अर्जित अवकाश','ਕਮਾਈ ਛੁੱਟੀ',0,0,3);`
  - Run `npx prisma generate`.
- [ ] **Step 4: Implement `types.ts`.**
  - Code rule: `/^[A-Z]{1,4}$/` after trim and upper-casing.
  - Reserved codes: `P A HD L WO H MP HLD OFF`.
  - Delete inside a `$transaction`: count the usage, then delete (the FK does the SetNull, and the cascade removes adjustments).
- [ ] **Step 5: Run** the test. Expected: PASS. Then run `npx tsc --noEmit -p .`: clean.
- [ ] **Step 6: Commit** `feat(leave): leave types table, seed CL/SL/EL, add/edit/delete`.

### Task 2: Balance engine

**Files:**
- Create: `src/lib/leave/balance.ts`
- Modify: `src/lib/hr/attendance.ts` (`MergedHrDay` gains `leaveTypeId: number | null`, filled from both sources)
- Test: `tests/leave-balance.test.ts`

**Interfaces:**
- Consumes: `LeaveTypeRow`, `listLeaveTypes` (Task 1); `getHrAttendanceDays` (now with `leaveTypeId`).
- Produces:
  - `type Side = "ADMIN" | "HR"`
  - `type BalanceRow = { opening: number; quota: number; adjusted: number; taken: number; balance: number }`
  - `proRataQuota(quota: number, doj: Date | null, year: number): number` (joined after the year → 0; joined before the year → the full quota)
  - `leaveDayValue(status: string, leaveTypeId: number | null): number` (L → 1, HD → 0.5, else 0; 0 when no type)
  - `computeBalance(o: { year: number; firstYear: number; quota: number; carryMax: number; doj: Date | null; taken: Map<number, number>; adjusted: Map<number, number> }): BalanceRow`
    - Years chain from `firstYear`; opening = `min(max(prevClosing, 0), carryMax)`.
  - `loadLeaveDays(side: Side, personIds: number[], from: string, to: string): Promise<{ personId: number; date: string; status: DayStatus; leaveTypeId: number | null }[]>`
  - `loadBalances(side: Side, personIds: number[], year: number): Promise<Map<number, Map<number, BalanceRow>>>`, keyed person → type id
    - `firstYear` per person = the year of the later of DOJ and the first day row; at least `year − 10`.
    - It uses one days query and one adjustments query.
  - `addAdjustment(o: { side: Side; personId: number; leaveTypeId: number; year: number; days: number; reason: string; userId: number }): Promise<{ ok: true } | { ok: false; error: "badDays" | "shortReason" }>`
    - `days` must be a non-zero multiple of 0.5; `reason` must be ≥ 5 characters after trim.

- [ ] **Step 1: Write failing tests:**
  - `proRataQuota(7, new Date(2027,6,10), 2027) === 4`
  - `proRataQuota(7, new Date(2025,0,1), 2027) === 7`
  - `proRataQuota(7, new Date(2028,0,1), 2027) === 0`
  - `proRataQuota(6, null, 2027) === 6`
  - `computeBalance` with quota 7, carryMax 3, firstYear 2026, taken {2026:2}, year 2027: opening 3 (5 capped to 3), balance 10
  - same, carryMax 0: opening 0
  - taken {2026:9} with quota 7: the 2027 opening is 0, not negative
  - an adjustment of +2.5 in 2027 adds to the balance
  - a quota cut: taken {2027:8}, quota 6 gives balance −2
  - DB, Admin: an employee with 2 CL days (L) and 1 CL HD day in 2031 has CL taken 2.5
  - DB, HR: the linked HR copy sees Admin's 2 CL days, and its own HrAttendanceDay override of one of those days to P leaves HR taken 1, while the Admin balance is unchanged
  - untyped L counts for no type
- [ ] **Step 2: Run** `npx vitest run tests/leave-balance.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `balance.ts` and the `MergedHrDay.leaveTypeId` field.
- [ ] **Step 4: Run** the test, plus `tests/hr*.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(leave): balances counted from attendance days, per side`.

### Task 3: Half-day leave is paid in full

**Files:**
- Modify: `src/lib/attendance/summary.ts`, and the four `summarizeMonth` callers (`payroll/run.ts`, `hr/payroll.ts`, `attendance/monthly/page.tsx`, `api/reports/attendance/route.ts`) so they pass `leaveTypeId`
- Test: `tests/summary.test.ts` (extend it, or create `tests/leave-pay.test.ts`)

**Interfaces:**
- Produces: `summarizeMonth` `days` items accept an optional `leaveTypeId?: number | null`. An HD day with a non-null `leaveTypeId` adds 0.5 to `present` and 0.5 to `paidLeave` instead of 1 to `halfDays`.

- [ ] **Step 1: Failing test:** a month with one HD + leaveTypeId 1 → `halfDays 0, present 0.5, paidLeave 0.5`; `payroll/calc` paidDays for that day = 1.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement**, and pass `leaveTypeId` through in every caller's day select.
- [ ] **Step 4: Run** the full suite, `npx vitest run`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(leave): a half day with leave is a full paid day`.

### Task 4: Marking leave (day and range)

**Files:**
- Create: `src/lib/leave/mark.ts`
- Modify: `src/app/(app)/attendance/actions.ts` (`saveDay` accepts status values `L:<typeId>` and `HD:<typeId>`; new `markLeaveRangeAction`)
- Test: `tests/leave-mark.test.ts`

**Interfaces:**
- Consumes: `loadBalances`, `leaveDayValue` (Task 2); `assertMonthOpen`, `MonthLockedError`.
- Produces:
  - `markLeaveDay(o: { side: Side; personId: number; date: string; status: "L" | "HD"; leaveTypeId: number | null; userId: number; remarks: string | null }): Promise<{ ok: true } | { ok: false; reason: "noBalance"; code: string; left: number }>`
    - The check is balance(year of date) + this day's current value for the same type ≥ the new value.
    - It writes a `manualOverride` row.
    - A status save without a type clears `leaveTypeId`.
  - `markLeaveRange(o: { side: Side; personId: number; leaveTypeId: number; from: string; to: string; userId: number; remarks: string | null }): Promise<{ ok: true; leave: string[]; absent: string[]; skipped: string[] } | { ok: false; reason: "locked"; month: string } | { ok: false; reason: "badRange" }>`
    - Range: `from ≤ to`, at most 366 days.
    - Skipped: weekly off (the person's setting), holidays, and days whose current status is P, HD or MP from punches (not manual).
    - Days are charged in date order against their own year's balance; the rest are written as manual A.
    - Any locked month in the range → nothing is written.
  - `saveDay` returns the error `t("leave.noBalance", {code, left})` when refused.
  - `markLeaveRangeAction(_: RangeState, form: FormData): Promise<RangeState>` with `type RangeState = { error?: string; result?: { leave: number; absent: number; code: string } } | undefined`, audited.

- [ ] **Step 1: Failing tests** (year 2031, quota CL 7 via `saveLeaveType` on a test type):
  - a day mark uses 1
  - a second mark of the same day with the same type is OK and does not double-count
  - HD mark takes 0.5
  - with 0 left, `{ok:false, reason:"noBalance"}` and the day is unchanged
  - re-marking a day as P gives the balance back
  - range Mon–Sun over 7 days with balance 3: 3 leave, 3 absent (Mon–Sat minus 3), Sunday skipped
  - a punched day in the range is skipped
  - a range 2031-12-30 → 2032-01-02 is charged to 2031 and 2032 separately
  - a locked month in the range gives `{reason:"locked", month:"2031-03"}` with no rows written
  - an HR range leaves the Admin balance unchanged
- [ ] **Step 2: Run** `npx vitest run tests/leave-mark.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `mark.ts` and wire up the actions. Add i18n keys `leave.noBalance`, `leave.rangeResult`, `leave.rangeLocked`, `leave.badRange` in a new `src/i18n/messages/leave.ts`, registered where the other message files are.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(leave): mark leave for a day or a date range, checked against the balance`.

### Task 5: Attendance page UI

**Files:**
- Modify: `src/app/(app)/attendance/page.tsx` (load types and `loadBalances` for the date's year; pass `leave: { id, code, name, left }[]` and the day's `leaveTypeId` in `DayRowData`)
- Modify: `src/app/(app)/attendance/DayRow.tsx`
- Create: `src/app/(app)/attendance/LeaveRange.tsx`
- Modify: `src/app/globals.css`, `src/i18n/messages/leave.ts`

**Interfaces:**
- Consumes: `saveDay` status values `L:<id>` / `HD:<id>` and `markLeaveRangeAction` (Task 4).
- Produces: UI only.

- [ ] **Step 1: The dropdown.**
  - After P, HD and A comes an `<optgroup label={t("leave.types")}>` with `L:<id>` options labelled `CL · 5 left`; an option is `disabled` when left < 1, unless it is the day's current type.
  - A second optgroup offers `HD:<id>` "½ CL · 5 left" (disabled when left < 0.5).
  - Plain `L` is shown only when the day is already untyped L.
  - `StatusChip` shows the type code for typed L.
- [ ] **Step 2: The "Leave lagao" button** (`btn sm`, label `leave.apply`) in the row opens a `<dialog>` with a type select (with left), from, to and remark. It submits `markLeaveRangeAction` and shows the result line `leave.rangeResult`.
- [ ] **Step 3: Check.** `npx tsc --noEmit -p .`, `npx eslint "src/app/(app)/attendance"`, and the i18n/raw-English test pass.
- [ ] **Step 4: Commit** `feat(leave): leave types in the day dropdown, Leave lagao for a date range`.

### Task 6: Leave settings page

**Files:**
- Create: `src/app/(app)/leave/page.tsx`, `src/app/(app)/leave/actions.ts`, `src/app/(app)/leave/LeaveTypeForm.tsx`
- Modify: `src/app/(app)/layout.tsx` (nav item `/leave`, label `nav.leave`, for Admin and HR), `src/components/Icon.tsx` (a `leave` icon), i18n
- Test: `tests/leave-actions.test.ts`

**Interfaces:**
- Consumes: `listLeaveTypes`, `saveLeaveType`, `leaveTypeUsage`, `deleteLeaveType`, `leaveName` (Task 1).
- Produces:
  - `saveLeaveTypeAction(_: FormState, form: FormData)`: Admin only (HR gets `leave.adminOnly`), audited `LeaveType` CREATE/UPDATE.
  - `deleteLeaveTypeAction(form: FormData)`: Admin only, audited with `{days}`, redirects to `/leave?deleted=<code>&days=<n>`.

- [ ] **Step 1: Failing tests:**
  - an HR user's save is refused and nothing changes
  - an Admin save creates a type
  - an Admin delete on a used type leaves the days as untyped L and writes an audit row with `days`
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Build the page.**
  - Table: code, name (three languages), quota, carry limit, used-days count.
  - Admin sees inline edit/add forms and a delete button whose `confirm()` text is `leave.deleteConfirm` {code, days}.
  - HR sees the table read-only.
- [ ] **Step 4: Run** the tests, tsc and lint. Expected: clean.
- [ ] **Step 5: Commit** `feat(leave): Leave settings page for Admin and HR`.

### Task 7: Employee Leave tab and Balance adjust

**Files:**
- Modify: `src/app/(app)/employees/[id]/page.tsx` (TABS gets `["leave","emp.tabLeave"]`, after loans)
- Create: `src/app/(app)/employees/[id]/LeaveTab.tsx` (server) and `AdjustLeave.tsx` (client)
- Modify: `src/app/(app)/employees/actions.ts` (`adjustLeaveAction`), i18n
- Test: `tests/leave-adjust.test.ts`

**Interfaces:**
- Consumes: `loadBalances`, `loadLeaveDays`, `addAdjustment` (Task 2).
- Produces: `adjustLeaveAction(_: FormState, form: FormData)`. The side comes from the role (HR → HR side, with the HR employee id). It checks access like `deleteEmployeeAction`, is audited, and revalidates the page.

- [ ] **Step 1: Failing tests:**
  - an Admin adjust of +3 CL for 2031 adds 3 to the Admin balance
  - the HR balance is unchanged
  - a reason "ok" (< 5 characters) is refused
  - days 0.3 is refused
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Build the tab.**
  - A year picker (`?tab=leave&year=`; default the current year) and the balance table: type, carried in, quota, adjusted, taken, balance; a negative balance uses `.chip r`.
  - The dates taken, grouped by type, as `dd-Mon` with ½ for HD, and untyped listed as "Leave".
  - The AdjustLeave form: type, days, reason.
- [ ] **Step 4: Run** the tests, tsc and lint.
- [ ] **Step 5: Commit** `feat(leave): Leave tab on the employee page, with balance adjust`.

### Task 8: Sheets show the type

**Files:**
- Modify:
  - `src/lib/reports/companySheets.ts` (`DayRecord` gains `leaveCode: string | null`; the day cell for L = `leaveCode ?? "EL"`; `countDays` returns `leave` = all leave days + 0.5 per HD with leave, and `cl` = leave with code CL)
  - `src/lib/reports/companyData.ts` (select the type code for both sides)
  - `src/lib/reports/attendanceRegister.ts` and `src/app/api/reports/attendance/route.ts` (the day cell shows the type code; one total column per type present that month plus `L` if untyped, replacing the single Leave column; a legend row with type names in the chosen language)
- Test: extend `tests/company-sheets.test.ts` (or the existing sheet test file) and `tests/attendance-register*.test.ts`

**Interfaces:**
- Consumes: `leaveName` (Task 1); the day rows with `leaveTypeId`.
- Produces: `countDays(days) → { present, absent, weeklyOff, holiday, leave, cl }`.
  - The Muster Roll grid prints `cl` in the CL column and `leave − cl` in the EL column, with TOTAL = `present + off + leave`.
  - The Monthly Performance layout is unchanged.

- [ ] **Step 1: Failing tests:**
  - a Performance day with a CL leave prints "CL"; an untyped one prints "EL"
  - Muster Roll: 2 CL + 1 SL → CL column 2, EL column 1, TOTAL includes 3
  - an HD with leave counts present 0.5 and leave 0.5 in `countDays`
  - the attendance register Excel has headers `CL`, `SL` when both occur and no `EL` column when EL didn't occur
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the full suite. Expected: all pass.
- [ ] **Step 5: Commit** `feat(leave): sheets print the leave type; client layouts unchanged`.

### Task 9: Leave Register (Excel + PDF)

**Files:**
- Create: `src/lib/leave/register.ts`, `src/app/api/reports/leave/[file]/route.ts`
- Modify: `src/app/(app)/leave/page.tsx` (a Register panel: year select, optional month, Excel/PDF buttons), i18n
- Test: `tests/leave-register.test.ts`

**Interfaces:**
- Consumes: `loadBalances`, `loadLeaveDays`, `listLeaveTypes`, `leaveName`; `Grid`, `gridToXlsx`, `gridToPdf`.
- Produces:
  - `leaveRegisterGrid(o: { company: string; lang: Lang; year: number; month: number | null; types: LeaveTypeRow[]; people: { empCode: string; name: string; rows: Map<number, BalanceRow>; takenInPeriod: Map<number, number>; dates: string }[] }): Grid`
  - Route: `GET /api/reports/leave/register.xlsx|register.pdf?year=YYYY[&month=MM]`. Signed in only, side from role, 400 on a bad year.
  - Columns: Sr, Code, Name, then per type: Carried, Quota, Adj, Taken, Bal; last: Dates. Landscape.

- [ ] **Step 1: Failing tests:**
  - the grid for 2 types has the header row with both codes and 5 sub-columns each
  - a person's Taken for month=3 counts only March, while Bal is at 31 March
  - the route returns 401 signed out, and 400 for `year=20x1`
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Balance at the period's end = opening + quota + adjusted − taken up to the period end.
- [ ] **Step 4: Run** the tests, tsc and lint.
- [ ] **Step 5: Commit** `feat(leave): Leave Register as Excel and PDF`.

### Task 10: Whole check

- [ ] Run the full suite, tsc, `npx eslint src tests`, and `npx next build`. All must be clean.
- [ ] On a copy of `prisma/test10.db`, on port 8083, check in the browser:
  - add a type
  - mark CL in the dropdown
  - Leave lagao over 5 days with balance 3
  - the Leave tab
  - delete a used type
  - the Register and the sheets download
  - no page errors
  - screenshots look right
- [ ] Final review of the branch, fix what it finds, then ask before push/PR.
