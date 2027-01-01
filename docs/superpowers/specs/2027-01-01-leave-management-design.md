# Leave types, quotas and balances

**Size:** project. Approved in conversation on 2027-01-01. Approach A (the leave type is written on the attendance day itself) was chosen over a separate leave ledger.

## Why

Today a day can be marked "L" (paid leave), but there is no kind of leave, no yearly quota and no balance. The client wants the leave kept in the system the way the factory keeps it on paper: Casual Leave 7 a year, Sick Leave 6 a year, Earned Leave, with a balance for each employee. When someone has no leave left the day stays Absent, so no one is paid for leave they don't have. The register must show it, as PDF and Excel.

## Today

- `DayStatus` has `L`. `summarizeMonth` counts it as `paidLeave`, and `calc.ts` pays it (`paidDays = present + 0.5·halfDays + paidLeave + weeklyOffs + holidays`).
- Admin days live in `AttendanceDay`. HR days are `HrAttendanceDay` rows laid over the main `AttendanceDay` rows of the linked employee (`getHrAttendanceDays`): what HR sees is HR's own row if there is one, otherwise the Admin row.
- A status chosen on the daily attendance page is saved by `saveDay` as a `manualOverride` row, which a punch rebuild never overwrites. The month must be open (`assertMonthOpen`). A locked month can be unlocked first, as today.
- Sheets:
  - The Muster Roll (`reports/attendanceRegister.ts`, `hr/musterPdf.ts`) prints a day code per date and one Leave total.
  - The client-format sheets (`companySheets.ts`: Monthly Performance and FORM-1) print "EL" for every L day and have one Leave column.

## Goals

- Leave types with a yearly quota and a carry-forward limit, one list shared by Admin and HR.
- A separate balance for the Admin side and the HR side of each employee.
- Mark leave from the attendance page: a type in the day's dropdown, and a "Leave lagao" button for a date range.
- No balance means the day is Absent.
- A Leave tab on the employee page, a Leave Register (PDF + Excel), and every sheet showing the leave type.
- Every word in English, Hindi and Punjabi. Day codes stay English (the client's rule), with a legend.

## Non-goals

- No unpaid leave type. All leave is paid, and anyone without leave is simply Absent. The client said an unpaid type would confuse people.
- No leave applications or approvals by employees. Admin and HR mark leave.
- No change to the HR PDF import. It keeps writing untyped L days.
- No change to payroll arithmetic beyond the half-day leave rule below.

## Anti-goals (a failure even if it works)

- A past month's salary changing because a leave type was edited or deleted.
- The balance disagreeing with the attendance grid. There is one source: the days.
- Client-format sheets changing their layout.

## Approaches

- **A. Type on the attendance day (chosen).** `AttendanceDay` and `HrAttendanceDay` get a `leaveTypeId`. The balance is always counted from the days. Attendance, salary and sheets keep working on `L`, so nothing can fall out of step.
- **B. A separate leave ledger table.** The balance can be read directly, but it is a second copy. Machine punches, imports, HR generate and edits all change days by other paths, and the ledger would drift. This is the same kind of sync bug the loan sync had.

## Design

### 1. Data

- **`LeaveType`**:
  - `id`
  - `code` (1–4 capital letters, unique; none of `P A HD L WO H MP HLD`)
  - `nameEn`, `nameHi?`, `namePa?` (Hindi and Punjabi fall back to English, as names do)
  - `quota` (days a year, a whole number ≥ 0)
  - `carryMax` (the most days that carry into the next year, ≥ 0)
  - `sort`
- **`leaveTypeId Int?`** on `AttendanceDay` and on `HrAttendanceDay`, with `onDelete: SetNull`.
  - It counts only when the status is `L` (a full day of leave) or `HD` (half worked, half leave).
  - A status change away from L/HD clears it.
- **`LeaveAdjustment`**:
  - `id`
  - `side` (`ADMIN` | `HR`)
  - `employeeId?` / `hrEmployeeId?` (one of them, with cascade delete)
  - `leaveTypeId` (cascade)
  - `year`
  - `days` (may be negative, steps of 0.5)
  - `reason` (required)
  - `userId`, `createdAt`
- **Seed** (my call): CL "Casual Leave" quota 7, SL "Sick Leave" quota 6, EL "Earned Leave" quota 0. The admin sets EL's quota and the carry limits.
- **Old L days** have no type. They show as "Leave", count as paid as before, and come off no balance.

### 2. Balance

For one employee, one side, one type and one calendar year (1 January to 31 December):

```
opening   = min(closing of the year before, carryMax)   0 before the first year with any leave data or quota
quota     = the type's quota, pro-rated for someone who joins that year:
            round(quota × months from the joining month to December ÷ 12)   (July → 7 × 6/12 = 3.5 → 4)
taken     = L days of that type + 0.5 × HD days of that type, dated in that year
adjusted  = sum of that year's adjustments
balance   = opening + quota + adjusted − taken
```

- The years chain back to the employee's joining year (or the first year the system has days for them, if later). The first year's opening is 0.
- **Admin side:** `AttendanceDay` rows. **HR side:** the merged HR days (HR's own row, else the Admin row), exactly what HR sees. So a CL the Admin marks also counts for HR until HR changes that day.
- **Going live:** leave an employee already has from paper records goes in once, as a Balance adjust with the reason "Opening balance".
- Editing a quota changes every balance at once. A balance can go negative if a quota is cut after leave was taken. It shows negative in red; past days are not changed.

### 3. Leave settings page

- A new sidebar item **Leave** (`/leave`) for Admin and HR.
- The table shows code, name in three languages, quota and carry limit.
  - **Admin:** add, edit, delete.
  - **HR:** reads the list only.
- **Delete** asks first: "EL is on 25 days. Deleting it turns those days into Leave without a type." The days keep `L` (paid), so no month's salary changes, even in a final or locked month. Its adjustments go with it. The action is audited.

### 4. Marking leave on the attendance page

- **Dropdown:** the day's status dropdown lists each type, e.g. "CL · 5 left", "SL · 6 left", "EL · 0 left (disabled)".
  - An untyped "Leave" stays in the list only on a day that already has it.
  - **Half-day leave:** choosing HD offers the same types for the other half. It takes 0.5, and the day is paid in full (see §6).
- **"Leave lagao" button** on each employee row: type, from date, to date, optional remark.
  - Sundays and weekly offs, holidays, and days with punches (P/HD from the machine) are skipped.
  - Days are filled in date order while the balance lasts. The rest are marked A (manual).
  - The result line says it plainly: "3 days CL marked, 2 days Absent: no CL left."
- **The server checks the balance** on every save, the dropdown included, and refuses leave that isn't there. The day then stays or becomes Absent, with the message "No CL left".
- **Months:**
  - A final or locked month refuses, as all attendance edits do. Unlock first, then edit.
  - A range that runs into a locked month marks none of it and says which month is locked.
- **Both sides:** Admin marks on Admin days; HR marks on HR days, against the HR balance.
- **Changing a leave day** to another status, or to another type, gives the balance back at once, because it is counted from the days.
- Every save is audited.

### 5. Employee page: Leave tab

- A new **Leave** tab next to Loans.
- A year picker. One row per type: carried in, quota, adjusted, taken, balance.
- Below that, the dates taken, grouped by type (½ marks a half day). Untyped Leave is listed on its own.
- **Balance adjust** button: type, days (±, steps of 0.5), reason, at least 5 characters.
  - It adjusts the side you are on: Admin adjusts the Admin balance, HR the HR balance (my call).
  - The action is audited.

### 6. Pay, and the half-day rule

- `L` of any type, or untyped, is paid as today.
- **New:** an `HD` day with a leave type counts as 0.5 present + 0.5 leave = 1 paid day. In `MonthSummary` it moves from `halfDays` to 0.5 `present` + 0.5 `paidLeave`, so `calc.ts` stays unchanged.

### 7. Sheets

- **Muster Roll** (Admin Excel/PDF and HR PDF):
  - The day cell prints the type code (CL, SL, EL) instead of L, untyped prints L, and half leave prints HD.
  - The totals get one column per leave type that appears in that month, plus L if any untyped.
  - The legend lists the types with their names in the chosen language.
- **Client-format sheets (Monthly Performance, FORM-1):** the layout is unchanged.
  - The day cell prints the real type code instead of the fixed "EL", and untyped stays "EL".
  - The one Leave column counts every leave day, with half leave as 0.5.
- **New Leave Register**, Excel + PDF, Admin and HR, in the reports area next to the Muster Roll:
  - Pick a year, or a month within it.
  - One row per employee. Per type: carried in, quota, adjusted, taken (in the period), balance (at the period's end).
  - The dates taken, in a final column or a second sheet.
  - Landscape, fitted with the existing `grid.ts` page rules.

## Left to the builder

- Exact component and file names, the migration, i18n keys.
- How the balance is computed efficiently for the whole list: one query per side per year range is expected. 60–100 employees is the size to expect.
- The register's PDF column widths.
- Tests first for:
  - the balance maths (pro-rata, carry cap, adjustments, negative)
  - range marking (skips, balance running out, locked month)
  - half-day pay
  - delete → untyped
  - the HR merged balance
  - sheet counts and codes
