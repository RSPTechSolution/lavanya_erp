# Sample Sheet, eSSL ID Column and Attendance Import: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The employee Excel template gains:
- an example row and header notes
- an `eSSL ID` column near the front
- `OT Rate` and `Salary From` columns
- a second "Attendance" sheet (EmpCode, Date, In, Out) that imports daily in/out times exactly like typed days, for HR and admin

**Architecture:**
- Parsing matches headers by name, with aliases, so old files and the client's future format both work.
- The typed-day logic in `saveDay` moves into one library function. The attendance screen and the import both call it.
- Attendance import checks every line first, then writes.

**Tech Stack:** Next.js 15 server actions, Prisma 6 + SQLite, ExcelJS, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-21-sample-sheet-and-attendance-import-design.md`

## Global Constraints

- **Example rows:** any row whose EmpCode starts with `EXAMPLE` (case-insensitive) is skipped silently on both sheets.
- **Header aliases:** `DeviceUserId` → `eSSL ID`; `OTRate` → `OT Rate`; `SalaryFrom` → `Salary From`. Header matching ignores case and surrounding spaces.
- **Required headers:**
  - Employees sheet: `EmpCode` and `Name`. A missing one is an error naming it.
  - Attendance sheet: `EmpCode` and `Date`.
- **`Salary From`** is `YYYY-MM`, and empty means the current month. **`OT Rate`** is a number ≥ 0, and empty keeps the current rate.
- **ExcelJS cell values:** date cells come back as `Date` at UTC midnight, and time-only cells as `Date` on 1899-12-30, also in UTC. Read both with the `getUTC*` methods.
- **Day order:** text dates are `YYYY-MM-DD`, or day first (`DD-MM-YYYY` or `DD/MM/YYYY`), never month first.
- **Attendance writes nothing if any line is refused:**
  - unknown code
  - bad date or time
  - duplicate person and date
  - Out not after In on a day shift
  - date in a locked month on the importer's side
- **Side:** HR reads and writes `HrEmployee`, `HrPunch` and `HrAttendanceDay`. Admin reads and writes `Employee` (within `employeeScope`), `Punch` and `AttendanceDay`.
- **Line endings:** keep each file's endings. `run.ts` and `[runId]/page.tsx` are CRLF. After every edit, check that `git diff --stat` shows a small diff.
- **Don't commit** `tsconfig.tsbuildinfo` or `NOV 26.pdf`.

## Review Focus

1. **A whole-number time like `9` or `17`,** or a time typed as text with seconds such as `09:00:00`. Read them as 09:00 and 17:00, not as errors. Test in Task 4.
2. **The same EmpCode on both sheets, new in this file.** Attendance must find the employee the Employees sheet just created. Test in Task 5.
3. **A night-shift person with In 20:00 and Out 04:30.** Accepted, and the out punch lands the next morning, as `typedPunchTimes` does. Test in Task 5.
4. **An admin importing a code that only exists as an HR employee, or the reverse.** Refused as unknown. Test in Task 5.
5. **Importing the downloaded template unchanged.** "Nothing to import", with no error rows. Test in Task 6.

---

### Task 1: Employees sheet parsed by header name, with aliases, new columns and example skip

**Files:**
- Modify: `src/lib/excel/employees.ts`
- Test: `tests/employee-import.test.ts`

**Interfaces:**
- Produces:
  - `EMPLOYEE_COLUMNS` (new order): `EmpCode, Name, eSSL ID, FatherName, DOB, Gender, DOJ, Department, Designation, Mobile, Address, BankName, AccountNo, IFSC, PAN, Aadhaar, UAN, PFNo, ESIIP, PFESICovered, PFApplicable, ESIApplicable, Shift, Basic, DA, HRA, Conveyance, OtherAllowance, OT Rate, Salary From`
  - `ImportRow` gains `otRate: number | null` and `salaryFrom: string | null` (`"YYYY-MM"`)
  - `isExampleCode(code: string): boolean`
  - `parseEmployeeWorkbook(buf)`: unchanged signature. It reads the sheet named "Employees", or failing that the first sheet.

- [ ] **Step 1: Write failing tests.** Build sheets by header name; the test helper builds rows from a header list.
  - `"reads columns in any order"`: headers `["Name","EmpCode","Basic"]` → `rows[0].employee.empCode === "1007"`
  - `"accepts the old DeviceUserId header as eSSL ID"`: `rows[0].employee.deviceUserId === "45"`
  - `"a missing EmpCode header is an error naming it"`: `errors[0].message` matches `/EmpCode/`
  - `"skips EXAMPLE rows"`: rows `EXAMPLE-001` and `example-2` plus one real row → `rows.length === 1`, `errors = []`
  - `"reads OT Rate and Salary From"`: `otRate === 85`, `salaryFrom === "2026-12"`
  - `"a bad Salary From is an error"`: `"Dec 2026"` → error matching `/Salary From/`
  - Keep the existing round-trip test passing.
- [ ] **Step 2: Run** `npx vitest run tests/employee-import.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - Build a map from normalised header to column index, mapping aliases to the canonical name.
  - Read each canonical column by name.
  - `OT Rate` must be a number ≥ 0, otherwise the error "OT Rate must be a number".
  - `Salary From` must match `^\d{4}-(0[1-9]|1[0-2])$`, otherwise the error "Salary From must look like 2026-12".
- [ ] **Step 4: Run** the test file. Expected: PASS.
- [ ] **Step 5: Commit** `feat: employee sheet read by header name; eSSL ID, OT Rate, Salary From; example rows skipped`

---

### Task 2: Template with example rows, header notes and an Attendance sheet; export carries OT and Salary From

**Files:**
- Modify: `src/lib/excel/employees.ts`, `src/app/api/employees/template/route.ts`, `src/app/api/employees/export/route.ts`
- Test: `tests/employee-import.test.ts`

**Interfaces:**
- Consumes: Task 1's columns and `parseEmployeeWorkbook`.
- Produces:
  - `ATTENDANCE_COLUMNS = ["EmpCode", "Date", "In", "Out"] as const`
  - `buildEmployeeWorkbook(employees: ExportEmployee[], opts?: { example?: boolean }): Promise<Buffer>`
    - Sheets: "Employees", then "Attendance".
    - With `example: true`, each sheet's row 2 is an `EXAMPLE-001` row in grey italics: a full realistic employee, and an attendance line for today's date with In 09:00 and Out 17:30.
    - Every header cell has a note.
  - `ExportEmployee.salary` gains `otRatePerHour?: number` and `effectiveFrom?: Date`. The export writes `OT Rate` and `Salary From` (`YYYY-MM`).
  - The template route calls `buildEmployeeWorkbook([], { example: true })`, with file name `employee-and-attendance-template.xlsx`.

- [ ] **Step 1: Write failing tests:**
  - `"the template's row 2 is an example and parses to nothing"`: `parseEmployeeWorkbook(template)` → `rows = []`, `errors = []`. The "Employees" sheet's `getRow(2).getCell(1).value === "EXAMPLE-001"`.
  - `"the template has an Attendance sheet with the four headers"`
  - `"eSSL ID is the third column"`
  - `"export writes OT Rate and Salary From"`: export one employee with `salary.otRatePerHour 90` and `effectiveFrom 2026-11-01`, parse it back → `otRate 90`, `salaryFrom "2026-11"`
- [ ] **Step 2: Run** the test file. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Pass `otRatePerHour` and `effectiveFrom` through in the export route: it already loads `salaries[0]`.
- [ ] **Step 4: Run** the test file. Expected: PASS.
- [ ] **Step 5: Commit** `feat: template with example rows, header notes and an Attendance sheet`

---

### Task 3: Salary From and OT Rate applied on import, without duplicate structures

**Files:**
- Modify: `src/lib/excel/applyImport.ts`
- Test: `tests/employee-import.test.ts`, in a describe that uses the database. Follow `tests/hr-generate.test.ts`, which imports with `HR`.

**Interfaces:**
- Consumes: `ImportRow.otRate` and `ImportRow.salaryFrom` (Task 1).
- Produces: the same `applyEmployeeImport` signature, with `ImportResult.effectiveFrom` dropped.
  - The import action builds its message from the rows' `salaryFrom`. If all rows share one month, it names that month; otherwise it says "from the month in each row".

**Rule, per side:**
- `effectiveFrom` is the 1st of `salaryFrom`, or of the current month when empty.
- A row with salary figures or an OT rate:
  - If a structure already starts on that exact date, update it (figures given, OT rate if given).
  - Otherwise, if the figures and OT rate equal the latest structure's, do nothing.
  - Otherwise create one, carrying the latest structure's OT rate when `OT Rate` is empty.

- [ ] **Step 1: Write failing tests**, admin side:
  - `"importing the same Salary From twice updates the structure"`: two imports for 2031-06, the second with basic 12000 → exactly 1 structure on 2031-06-01, with basic 12000.
  - `"an OT rate alone sets the rate"`: a row with only OT Rate 95 and Salary From 2031-07 → the latest structure has `otRatePerHour 95` and the other figures carried over.
  - `"HR import honours Salary From"`, with `HR`.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement** in both branches. Extract a helper `upsertSalary(tx, side, employeeId, row, latest)` to avoid duplicating the logic.
- [ ] **Step 4: Run** `npx vitest run tests/employee-import.test.ts tests/hr-generate.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: import sets salary from a chosen month and the OT rate, without duplicate structures`

---

### Task 4: One typed-day function shared by the attendance screen and import; sheet date and time parsing

**Files:**
- Create: `src/lib/attendance/typedDay.ts` and `src/lib/excel/attendance.ts` (parsing only, in this task)
- Modify: `src/app/(app)/attendance/actions.ts`. `saveDay` calls `writeTypedDay`, then applies status and remarks as today.
- Test: `tests/attendance-import.test.ts` (new) for parsing. The existing `tests/typed-punch-day.test.ts` must stay green.

**Interfaces:**
- Produces:
  - `class TypedDayError extends Error {}`
  - `writeTypedDay(input: { side: "ADMIN" | "HR"; employeeId: number; date: string; inT: string; outT: string; userId: number }): Promise<void>`
    - This is exactly the current `saveDay` block, from the shift lookup through `rebuildDays` / `rebuildHrDays`, without status and remarks.
    - It throws `TypedDayError("Out time must be after in time.")` on a day shift when Out ≤ In.
    - It does not check access or the lock: callers do.
  - `parseSheetDate(v: ExcelJS.CellValue): string | null`. Returns `"YYYY-MM-DD"`, or null when the value is not valid.
  - `parseSheetTime(v: ExcelJS.CellValue): string | null`
    - Returns `"HH:MM"`, or `""` when the cell is blank, or null when the value is not valid.
    - It accepts:
      - an Excel time (a UTC `Date`)
      - a number 0–23 (whole hours)
      - a fraction of a day between 0 and 1
      - `H:MM`, `HH:MM` and `HH:MM:SS`
      - any of those with `AM` or `PM`

- [ ] **Step 1: Write failing tests:**
  - `parseSheetDate`:
    - `new Date(Date.UTC(2026,11,5))` → `"2026-12-05"`
    - `"2026-12-05"`, `"05-12-2026"` and `"05/12/2026"` → `"2026-12-05"`
    - `"31-02-2026"` → null
    - `"12/31/2026"` → null
  - `parseSheetTime`:
    - Excel time `new Date(Date.UTC(1899,11,30,9,5))` → `"09:05"`
    - `"9:00"` → `"09:00"`
    - `"9:00 PM"` → `"21:00"`
    - `"12:15 AM"` → `"00:15"`
    - `"09:00:00"` → `"09:00"`
    - `9` → `"09:00"`
    - `0.75` → `"18:00"`
    - `""` → `""`
    - `"25:00"` → null
    - `"abc"` → null
- [ ] **Step 2: Run** `npx vitest run tests/attendance-import.test.ts`. Expected: FAIL, because the module is missing.
- [ ] **Step 3: Implement** the parsers and `writeTypedDay`, and refactor `saveDay` to use it. Catch `TypedDayError` in `saveDay` and return `{ error: e.message }`.
- [ ] **Step 4: Run** `npx vitest run tests/attendance-import.test.ts tests/typed-punch-day.test.ts`, then `npx tsc --noEmit`. Expected: PASS, and no type errors.
- [ ] **Step 5: Commit** `refactor: one typed-day writer for the attendance screen and import; Excel date/time parsing`

---

### Task 5: Attendance sheet import (check everything, then write)

**Files:**
- Modify: `src/lib/excel/attendance.ts`
- Test: `tests/attendance-import.test.ts`. Use dates in 2036, which no other test file uses, and make the admin's 2036-03 run LOCKED for the lock test.

**Interfaces:**
- Consumes: `parseSheetDate`, `parseSheetTime`, `writeTypedDay` (Task 4); `isMonthLocked`; `employeeScope`; `isExampleCode`.
- Produces:
  - `type AttendanceRow = { row: number; empCode: string; date: string; inT: string; outT: string }`
  - `parseAttendanceSheet(buf: Buffer): Promise<{ rows: AttendanceRow[]; errors: { row: number; message: string }[]; present: boolean }>`
    - `present` is false when the file has no "Attendance" sheet.
    - Lines with all four cells empty, and EXAMPLE lines, are skipped.
  - `applyAttendanceImport(rows: AttendanceRow[], user: Pick<SessionUser, "id" | "role">): Promise<{ errors?: { row: number; message: string }[]; days?: number }>`
    - It checks every line before writing anything. The checks, with their exact messages:
      - unknown code on the user's side: "No employee with code X"
      - duplicate person and date: "X on 2036-01-05 appears twice (also row N)"
      - day shift with Out ≤ In: "Out time must be after in time"
      - locked month: "2036-03 is locked"
    - Then it writes each line with `writeTypedDay` and returns `days` = the number of lines written.

- [ ] **Step 1: Write failing tests:**
  - `"an admin line 09:00–17:30 makes a Present day with worked minutes after the break"`
    - General shift with a 30-minute break: `workedMinutes === 480`, `status === "P"`.
    - If the test database's General shift differs, read its `breakMinutes`, compute the expectation, and say so in a comment.
  - `"an HR line writes HR punches, not main ones"`
  - `"a device punch on the same day survives"`
  - `"a muster-roll override day is replaced"`: seed an `AttendanceDay` with `manualOverride: true` and status `A` → after import, the status comes from the punches.
  - `"a night shift 20:00–04:30 is accepted"`: create a night shift, and check the out punch's date is the next day.
  - `"unknown code, duplicate, out-before-in and locked month are refused, and nothing is written"`: one file with four bad lines plus one good line → 4 errors, 0 punches for the good employee.
  - `"admin cannot import an HR-only code"`
  - `"an employee new in the same file is found"`: covered in Task 6's action test, because it needs both sheets.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run tests/attendance-import.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: import daily in/out times from the Attendance sheet`

---

### Task 6: Import action and page

**Files:**
- Modify: `src/app/(app)/employees/import/actions.ts`, `src/app/(app)/employees/import/page.tsx`
- Create: `src/lib/excel/importFile.ts`. It holds `importWorkbook(buf: Buffer, user): Promise<ImportState>`, so the logic is testable without a server action.
- Test: `tests/attendance-import.test.ts`

**Interfaces:**
- Consumes: `parseEmployeeWorkbook`, `applyEmployeeImport`, `parseAttendanceSheet`, `applyAttendanceImport`.
- Produces: `importWorkbook(buf, user): Promise<{ errors?: { row: number; message: string; sheet?: "Employees" | "Attendance" }[]; ok?: string }>`
  1. Parse both sheets. If either has errors, return all of them, each tagged with its sheet.
  2. If neither sheet has rows, return the error "Nothing to import: the file has only the example rows or is empty."
  3. Apply the employees, then the attendance. If the attendance check fails, the employees are already saved, so name that in the message: "Employees were saved; fix these attendance rows and upload again."
  4. The `ok` message: "Imported 3 employees (1 new, 2 updated) and 62 attendance days. Salaries apply from December 2026."

- [ ] **Step 1: Write failing tests:**
  - `"the unchanged template says nothing to import"`
  - `"a new employee and their attendance in one file"`: the Employees row `NEW-1` and an Attendance line for `NEW-1` → `ok` matches `/1 new/` and `/1 attendance day/`, and the punches exist.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement `importWorkbook`.** The action calls it, audits, and revalidates `/employees` and `/attendance`.
  - The page's error table shows a Sheet column.
  - "How it works" says:
    - Download the template, which has an example row on both sheets. Leave it or overwrite it; it is never imported.
    - The Attendance sheet has one line per person per day (Date like 05-12-2026, In and Out like 09:00). The app works out Present, Half day and OT from the shift.
    - eSSL ID is the user ID on the attendance machine.
- [ ] **Step 4: Run** `npx vitest run`, then `npx tsc --noEmit`. Expected: the whole suite is green.
- [ ] **Step 5: Check in the browser on demo.db** (`next dev -p 8082`; restore demo.db from a copy afterwards):
  - Download the template and check it has the example rows and the eSSL ID column.
  - Import a filled file with one new employee and 3 attendance days, and check the days appear on Attendance with the right worked hours.
  - Import a file with a bad time, and check the error table shows the sheet and row.
- [ ] **Step 6: Commit** `feat: one upload imports employees and their daily in/out times`
