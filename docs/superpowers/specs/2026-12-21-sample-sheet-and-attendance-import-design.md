# Sample sheet with an example row, eSSL ID column, and attendance import

**Size:** small project. Approved in conversation on 2026-12-21: the client's daily in/out times (option A), and the sample-sheet design as proposed. The client's own sheet format (item 5) will come later and may change column names and order. Matching columns by header name, below, keeps that change cheap.

## Why

- HR wants to fill one Excel sheet by hand with employees, salary figures, payroll details and **daily in/out times**, upload it, and have the app work out attendance and pay.
- Staff download the template and don't know what goes where: it has headers only.
- The eSSL ID column exists, but it is called `DeviceUserId` and sits 22nd, so nobody recognised it.

## Today

- `src/lib/excel/employees.ts` builds and parses the employee sheet.
  - The header row must match `EMPLOYEE_COLUMNS` **exactly and in order**.
  - The template (`/api/employees/template`) is that header with no rows.
- `src/lib/excel/applyImport.ts` writes rows for HR (into `HrEmployee`) or admin (into `Employee`).
  - Salary always starts on the 1st of the current month.
  - The OT rate is carried over from the previous structure and can't be set.
  - Importing twice in one month adds a second structure with the same `effectiveFrom`.
- A typed day (`saveDay` in `src/app/(app)/attendance/actions.ts`):
  1. replaces that day's MANUAL punches (`forDate` = the day) and leaves device punches alone
  2. clears `manualOverride`
  3. rebuilds the day from punches with the person's shift and break (`rebuildDays` / `rebuildHrDays`)
- Neither side has an attendance import.

## Design

### Employees sheet ("Employees")

- **Columns are matched by header name, not position,** and in any order. Unknown headers are ignored. A required header that is missing (`EmpCode`, `Name`) is an error naming it.
- **Aliases** keep old files working:
  - `DeviceUserId` = `eSSL ID`
  - `OTRate` = `OT Rate`
  - `SalaryFrom` = `Salary From`
- **New template order:** `EmpCode`, `Name`, `eSSL ID`, then the rest as today, then `Basic`, `DA`, `HRA`, `Conveyance`, `OtherAllowance`, `OT Rate`, `Salary From`.
- **New columns:**
  - `OT Rate`: ₹ per OT hour, a number ≥ 0. Empty keeps the current rate.
  - `Salary From`: `YYYY-MM`. Empty means the current month. A month that is not valid is an error.
- **Salary rule:** a row with salary figures or an OT rate sets the structure that starts on the 1st of `Salary From`.
  - If a structure already starts on that date, it is **updated**, not duplicated.
  - Otherwise one is created, unless the figures equal the current structure (as today).
- **Example row:** the template has an example in row 2 (`EmpCode` `EXAMPLE-001`, a full realistic row), in grey italics.
  - Any row whose EmpCode starts with `EXAMPLE` (any case) is skipped on import, silently and not counted.
  - Overwriting the example with real data imports it.
- **Header notes:** each header cell has an Excel note saying what to type. For example:
  - `PFESICovered`: "Y or N"
  - `Salary From`: "Month the salary starts, like 2026-12. Empty = this month"
  - `eSSL ID`: "The user ID this person has on the eSSL machine"
- **Export** writes the same columns, including the current structure's OT rate and its `Salary From` month.

### Attendance sheet ("Attendance")

- A second sheet in the same template, with columns `EmpCode`, `Date`, `In`, `Out` and an example line for `EXAMPLE-001`.
- **One line is one person's one day.** `Date` may be:
  - an Excel date
  - `2026-12-05`
  - `05-12-2026` or `05/12/2026` (day first)

  `In` and `Out` may be an Excel time or `9:00`, `09:00`, `9:00 AM`, `21:30`.
- **On import, for each line,** exactly what a typed day does:
  - It replaces that day's typed punches and keeps the machine's punches.
  - It clears any manual override on that day, including days that came from the November muster roll.
  - It rebuilds the day with the person's shift and break.

  Blank `In` and `Out` together means "no typed punches that day".
- **Side:** EmpCode is looked up on the importer's side: HR among `HrEmployee`, admin among employees it can see.
- **All-or-nothing check first.** Nothing is written if any line has:
  - an unknown code, or a code that appears in neither the employee sheet nor the database
  - a bad date or time
  - Out not after In on a day shift (night shifts may cross midnight)
  - the same person and date twice
  - a date in a locked month on that side

  The error lists rows like today's import errors.
- **Order:** the employee sheet is applied first, then attendance, so a new person and their days can come in one file.
- A file may have either sheet or both. A file with only example rows reports "nothing to import".

### Import page

- The "How it works" panel mentions the Attendance sheet and the example row.
- The result message counts employees and attendance days: "Imported 3 employees (1 new, 2 updated) and 62 attendance days."

## Non-goals

- No leave or status column in the attendance sheet: statuses come from the times, as for typed days. Fix exceptions on the Attendance screen.
- Not the client's own sheet format (item 5, later).
- No Hindi or Punjabi headers (item 1, later).

## Tests (written first)

**Parsing**
- headers in any order
- the `DeviceUserId` alias
- a missing EmpCode header is an error
- EXAMPLE rows are skipped
- `Salary From` and `OT Rate` are parsed, and a bad month is an error

**Template**
- row 2 is the example, and parsing the template as-is gives 0 rows and 0 errors

**Salary**
- the same `Salary From` imported twice updates rather than duplicates
- an OT rate alone creates or updates the structure

**Attendance parse**
- each date and time form above
- an unknown code, a duplicate, out-before-in on a day shift, and a locked month are each refused, with nothing written

**Attendance apply**
- an admin line with 09:00–17:30 gives a Present day with the worked minutes after the break
- an HR line writes HR punches, not main ones
- a device punch on the same day survives
- a muster-roll override day is replaced by the imported times

## Left to the builder

The exact wording of the header notes, and the grey style of the example row.
