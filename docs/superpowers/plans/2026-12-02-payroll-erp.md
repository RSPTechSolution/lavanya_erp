# Lavanya Payroll ERP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A web payroll system for PF/ESI-covered employees: employees, attendance (manual + eSSL), payroll with PF/ESI/LWF, loans, salary sheet/slips and compliance files, with Admin and HR roles over one set of records.

**Architecture:** Next.js App Router monolith. Pure, unit-tested calculation modules (`src/lib/attendance`, `src/lib/payroll`, `src/lib/loans`) hold all business rules; pages and server actions only load data, call them, and save. Every employee query goes through one scope helper so HR can never see a non-covered employee.

**Tech Stack:** Next.js (TypeScript, App Router, server actions), Tailwind, Prisma + SQLite, iron-session + bcryptjs, exceljs, pdfkit, zod, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-payroll-erp-design.md`

## Global Constraints

- One set of records: no duplicate employee/attendance tables, no per-role copies. Compliance files are generated only from `Payslip` rows of a FINAL/LOCKED run.
- HR sees only `Employee.pfEsiCovered = true`; Admin sees all. HR cannot open Settings or Users.
- All rates/ceilings live in `Setting`, defaults: `pf.rate=0.12`, `pf.ceiling=15000`, `eps.rate=0.0833`, `esi.empRate=0.0075`, `esi.erRate=0.0325`, `esi.ceiling=21000`, `lwf.employee=5`, `lwf.employer=20`, `payroll.dayBasis=MONTH` (or `26`), `esi.includeOT=false`.
- Money stored as integers (rupees) in Payslip; rounding to nearest rupee, except employee ESI which rounds **up**.
- A LOCKED month rejects any attendance, loan or payslip change.
- Every create/update/delete on Employee, AttendanceDay, SalaryStructure, Loan, PayrollRun writes an `AuditLog` row.
- Default seed admin `admin` / `admin123` with `mustChangePassword=true`.
- No income tax/TDS, no Punjab Development Tax.

## Review Focus

1. HR opens `/employees/<id>` (or any action) for a non-covered employee → 404, not data. (Task 2 test)
2. Missed out-punch → day status `MP`, counts 0 paid days, appears in the exceptions list until fixed by hand. (Task 4 test)
3. Excel import with a duplicate `empCode` or invalid row → row-level error list, nothing imported. (Task 3 test)
4. Editing attendance or re-running payroll in a LOCKED month → rejected with a clear message. (Task 7 test)
5. Re-running a DRAFT payroll → replaces the draft; loan balances change only when a run is finalized, so EMIs are never deducted twice. (Task 6 test)

---

### Task 1: Project setup, database, auth and roles

**Files:**
- Create: project via `create-next-app`, `prisma/schema.prisma`, `prisma/seed.ts`, `src/lib/db.ts`, `src/lib/session.ts`, `src/lib/audit.ts`, `src/middleware.ts`, `src/app/login/page.tsx`, `src/app/(app)/layout.tsx` (sidebar + role-aware nav), `src/app/(app)/change-password/page.tsx`, `src/app/(app)/users/page.tsx` (Admin only), `vitest.config.ts`
- Test: `tests/session.test.ts`

**Interfaces:**
- Produces: `prisma` client (`src/lib/db.ts`); `getSessionUser(): Promise<{id:number; name:string; role:'ADMIN'|'HR'} | null>`; `requireUser(): Promise<SessionUser>` (redirects to /login); `requireAdmin(): Promise<SessionUser>` (throws 403); `audit(userId:number, entity:string, entityId:number, action:'CREATE'|'UPDATE'|'DELETE', changes:object): Promise<void>`; `getSetting(key:string): Promise<string>` and `getSettingsMap(): Promise<Record<string,string>>` in `src/lib/settings.ts`.
- Schema: all models from the spec's data model, with these exact enums: `Role {ADMIN HR}`, `PunchSource {DEVICE MANUAL}`, `DayStatus {P A HD L WO H MP}`, `LoanType {LOAN ADVANCE}`, `RunStatus {DRAFT FINAL LOCKED}`. Unique: `Employee.empCode`, `Employee.deviceUserId`, `AttendanceDay(employeeId,date)`, `PayrollRun(year,month)`, `Payslip(runId,employeeId)`. `User.mustChangePassword Boolean`.

- [ ] **Step 1:** `git init`; `npx create-next-app@latest . --ts --tailwind --app --src-dir --eslint --use-npm --no-import-alias`; install `prisma @prisma/client iron-session bcryptjs zod exceljs pdfkit` and dev `vitest @types/bcryptjs @types/pdfkit tsx`. Add scripts `test: vitest run`, `db:seed: tsx prisma/seed.ts`.
- [ ] **Step 2:** Write schema; `npx prisma migrate dev --name init`. Seed: admin user, default settings (Global Constraints), one shift `General 09:00–17:00, fullDayHours 8, halfDayHours 4, graceMinutes 15, otAllowed false, otAfterHours 8`.
- [ ] **Step 3: Failing test** `tests/session.test.ts`: `verifyPassword('admin123', await hashPassword('admin123'))` is true; wrong password false. (`hashPassword`/`verifyPassword` in `src/lib/session.ts`.)
- [ ] **Step 4:** Implement; middleware redirects unauthenticated requests to `/login` (except `/login`, `/iclock/*`); users with `mustChangePassword` go to `/change-password`. Users page: Admin creates/disables users, sets role.
- [ ] **Step 5:** `npm test` PASS; `npm run dev`, log in as admin, forced to change password, then dashboard shell loads.
- [ ] **Step 6:** Commit `feat: project setup, auth, roles`.

### Task 2: Employee scope and employee master

**Files:**
- Create: `src/lib/access.ts`, `src/app/(app)/employees/page.tsx` (list, search, filter active), `src/app/(app)/employees/[id]/page.tsx` (tabs: Personal, Statutory, Bank, Salary, Loans, Attendance), `src/app/(app)/employees/new/page.tsx`, `src/app/(app)/employees/actions.ts`, `src/lib/validation/employee.ts`
- Test: `tests/access.test.ts`, `tests/employee-validation.test.ts`

**Interfaces:**
- Produces: `employeeScope(user: SessionUser): Prisma.EmployeeWhereInput` → `{}` for ADMIN, `{ pfEsiCovered: true }` for HR; `getEmployeeForUser(user, id:number): Promise<Employee>` → throws `notFound()` when outside scope. **Every later task loads employees only through these two.** `employeeSchema` (zod) for create/update; `saveSalaryStructure(employeeId, data, user)` creates a new row with `effectiveFrom` (history kept, never overwritten).

- [ ] **Step 1: Failing tests:** `employeeScope({role:'HR'})` equals `{pfEsiCovered:true}`; `employeeScope({role:'ADMIN'})` equals `{}`; with a test DB (`DATABASE_URL=file:./test.db`, reset per file), HR `getEmployeeForUser` on a non-covered employee rejects with notFound. Validation: empCode required; IFSC must match `/^[A-Z]{4}0[A-Z0-9]{6}$/`; UAN 12 digits if present; ESI IP 10 digits if present; Aadhaar 12 digits if present.
- [ ] **Step 2:** Run, expect FAIL.
- [ ] **Step 3:** Implement helpers, pages and server actions (each action: `requireUser` → `getEmployeeForUser` → validate → save → `audit`). New employee created by HR is forced to `pfEsiCovered=true`.
- [ ] **Step 4:** `npm test` PASS. Manual: create HR user, verify list shows only covered employees and a non-covered id URL returns 404.
- [ ] **Step 5:** Commit `feat: employee master with role scope`.

### Task 3: Employee Excel import/export

**Files:**
- Create: `src/lib/excel/employees.ts`, `src/app/(app)/employees/import/page.tsx`, `src/app/api/employees/export/route.ts`, `src/app/api/employees/template/route.ts`
- Test: `tests/employee-import.test.ts`

**Interfaces:**
- Consumes: `employeeSchema`, `employeeScope`.
- Produces: `parseEmployeeWorkbook(buf: Buffer): Promise<{rows: EmployeeInput[]; errors: {row:number; message:string}[]}>`; `buildEmployeeWorkbook(employees: EmployeeWithSalary[]): Promise<Buffer>`. Columns (fixed order, header row 1): `EmpCode, Name, FatherName, DOB, Gender, DOJ, Department, Designation, Mobile, Address, BankName, AccountNo, IFSC, PAN, Aadhaar, UAN, PFNo, ESIIP, PFESICovered(Y/N), PFApplicable(Y/N), ESIApplicable(Y/N), DeviceUserId, Shift, Basic, DA, HRA, Conveyance, OtherAllowance`.

- [ ] **Step 1: Failing tests:** a workbook built by `buildEmployeeWorkbook` round-trips through `parseEmployeeWorkbook` with equal data; a workbook with two rows sharing `EmpCode` returns an error for row 3 and `rows` still parsed but import action refuses; bad IFSC → error naming the row; existing empCode in DB → treated as update.
- [ ] **Step 2:** Run, FAIL.
- [ ] **Step 3:** Implement; import action runs everything in one `prisma.$transaction` and only when `errors` is empty; shows error table otherwise. HR import forces `pfEsiCovered=Y`. Export respects `employeeScope`.
- [ ] **Step 4:** PASS; manual: download template, fill 3 rows, import, export.
- [ ] **Step 5:** Commit `feat: employee excel import/export`.

### Task 4: Attendance — shifts, holidays, punches → days, manual entry

**Files:**
- Create: `src/lib/attendance/derive.ts`, `src/lib/attendance/rebuild.ts`, `src/app/(app)/attendance/page.tsx` (daily grid: date picker, all scoped employees, in/out/status editable), `src/app/(app)/attendance/monthly/page.tsx` (month × employee status grid, totals), `src/app/(app)/attendance/exceptions/page.tsx` (MP and late list), `src/app/(app)/attendance/actions.ts`, `src/app/(app)/shifts/page.tsx`, `src/app/(app)/holidays/page.tsx`
- Test: `tests/attendance-derive.test.ts`

**Interfaces:**
- Produces: `deriveDay(punches: Date[], shift: ShiftRule, date: string, isHoliday: boolean, isWeeklyOff: boolean): {inTime: Date|null; outTime: Date|null; workedMinutes:number; status: DayStatus; otMinutes:number; lateMinutes:number}`; `rebuildDays(employeeId:number, from:string, to:string): Promise<void>` (skips days with `manualOverride=true`); `assertMonthOpen(year:number, month:number): Promise<void>` throws `MonthLockedError` if a LOCKED run exists (in `src/lib/payroll/lock.ts`, used by Tasks 4–7). Weekly off = Sunday by default (`Setting attendance.weeklyOff=0`).

- [ ] **Step 1: Failing tests** (shift 09:00–17:00, full 8h, half 4h, grace 15, otAllowed true, otAfterHours 8):
  - punches 09:10, 17:30 → `P`, worked 500, ot 20, late 0
  - punches 09:30, 17:00 → `P`, late 30
  - punches 09:00, 13:30 → `HD`, worked 270
  - punches 09:00, 11:00 → `A`
  - single punch 09:05 → `MP`, worked 0
  - no punches, holiday → `H`; no punches, weekly off → `WO`; no punches → `A`
  - punches 09:00, 12:00, 13:00, 17:00 → first in / last out, worked 480
  - punches 21:00 and next-day 05:00 for a 21:00–05:00 shift → worked 480 (out earlier than in → +24h)
  - otAllowed false → ot 0
- [ ] **Step 2:** Run, FAIL.
- [ ] **Step 3:** Implement `deriveDay` (pure) then `rebuildDays`. Manual entry: saving in/out creates `Punch(source=MANUAL, createdBy)` and recalculates; setting status directly (e.g. `L`) sets `manualOverride=true`. All actions call `assertMonthOpen` and `audit`.
- [ ] **Step 4:** PASS; manual: mark a day, see monthly grid totals.
- [ ] **Step 5:** Commit `feat: attendance with shifts and manual entry`.

### Task 5: Payroll calculation engine (pure)

**Files:**
- Create: `src/lib/payroll/calc.ts`
- Test: `tests/payroll-calc.test.ts`

**Interfaces:**
- Produces:
  ```ts
  type SalaryInput = { basic:number; da:number; hra:number; conveyance:number; otherAllowance:number; otRatePerHour:number };
  type AttendanceSummary = { present:number; halfDays:number; paidLeave:number; weeklyOffs:number; holidays:number; otMinutes:number; daysInMonth:number };
  type Flags = { pfApplicable:boolean; esiApplicable:boolean };
  type Rates = { pfRate:number; pfCeiling:number; epsRate:number; esiEmpRate:number; esiErRate:number; esiCeiling:number; lwfEmployee:number; lwfEmployer:number; dayBasis:'MONTH'|26; esiIncludeOT:boolean };
  function calcPayslip(s:SalaryInput, a:AttendanceSummary, f:Flags, r:Rates, loanDeduction:number, advanceDeduction:number, otherDeduction:number): PayslipCalc
  ```
  `PayslipCalc` fields = the Payslip money fields in the spec plus `paidDays`, `ncpDays` (days not paid), `pfWage`, `esiWage`, earned components.
- Rules exactly as spec "Payroll calculation rules": paidDays = present + 0.5×halfDays + paidLeave + weeklyOffs + holidays; earned = component × paidDays / basisDays; ESI eligibility judged on full-rate gross (sum of components) ≤ ceiling; EPS = round(pfWage × 0.0833); employer EPF = pfEmployee − EPS.

- [ ] **Step 1: Failing tests** (default rates, 30-day month):
  - Basic 10000, DA 2000, HRA 3000, Other 1000, full month → gross 16000, pfEmployee 1440, eps 1000, pfEmployerEpf 440, esiEmployee 120, esiEmployer 520, lwf 5, net 14435.
  - Basic 15000, DA 3000, HRA 4000, full month → gross 22000, pfWage 15000, pfEmployee 1800, eps 1250, pfEmployerEpf 550, esi 0/0, net 20195.
  - Same as first, paidDays 15 → gross 8000, pfEmployee 720, esiEmployee 60, net 7215, ncpDays 15.
  - Gross 16333 → esiEmployee 123 (rounded up).
  - pfApplicable false → pf fields 0; esiApplicable false → esi 0.
  - OT: otMinutes 120, otRatePerHour 100 → otPay 200 added to gross; esiWage excludes it when `esiIncludeOT=false`.
  - dayBasis 26 with paidDays 26 → full components.
  - Deductions larger than gross → net 0 floor and `warnings` contains `"NEGATIVE_NET"`.
- [ ] **Step 2:** Run, FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: payroll calculation engine`.

### Task 6: Loans/advances and payroll runs

**Files:**
- Create: `src/lib/loans.ts`, `src/lib/payroll/run.ts`, `src/lib/payroll/lock.ts`, `src/app/(app)/loans/page.tsx`, `src/app/(app)/loans/actions.ts`, `src/app/(app)/payroll/page.tsx` (list runs), `src/app/(app)/payroll/[runId]/page.tsx` (sheet preview, per-employee other deduction edit, Finalize/Lock buttons), `src/app/(app)/payroll/actions.ts`, `src/app/(app)/settings/page.tsx` (Admin only; edits `Setting` incl. company name/address/PF code/ESI code)
- Test: `tests/loans.test.ts`, `tests/payroll-run.test.ts`

**Interfaces:**
- Consumes: `calcPayslip`, `employeeScope`, `assertMonthOpen`, `getSettingsMap`.
- Produces: `emiDue(loan:{emi:number; balance:number; startMonth:string; status:string}, ym:string): number` (`ym` = `"2026-12"`); `createOrRefreshRun(year, month, user): Promise<PayrollRun>` (DRAFT; deletes and rebuilds its payslips for all **active employees** — run is company-wide, not role-scoped, so HR and Admin see the same run; HR's view of it is filtered by `employeeScope`); `finalizeRun(runId, user)` (DRAFT→FINAL, writes `LoanRepayment` rows and reduces balances, closes loans at 0); `lockRun(runId, user)` (FINAL→LOCKED, Admin only); `reopenRun(runId, user)` (FINAL→DRAFT, reverses repayments; LOCKED cannot reopen).

- [ ] **Step 1: Failing tests:** `emiDue` with emi 2000, balance 1500 → 1500; before startMonth → 0; closed → 0. Run (test DB): refreshing a DRAFT twice leaves one payslip per employee and loan balance unchanged; `finalizeRun` reduces balance by EMI once; `reopenRun` restores it; `createOrRefreshRun` on a LOCKED month throws `MonthLockedError`; `getEmployeeForUser`-style filtering: HR run view excludes non-covered payslips.
- [ ] **Step 2:** Run, FAIL. **Step 3:** Implement. **Step 4:** PASS; manual: run December, view sheet, finalize.
- [ ] **Step 5:** Commit `feat: loans and payroll runs`.

### Task 7: Outputs — salary sheet, slips, ECR, ESI, registers, lock enforcement

**Files:**
- Create: `src/lib/reports/salarySheet.ts`, `src/lib/reports/slipPdf.ts`, `src/lib/reports/ecr.ts`, `src/lib/reports/esi.ts`, `src/lib/reports/attendanceRegister.ts`, `src/app/api/payroll/[runId]/[kind]/route.ts` (`kind` ∈ `sheet.xlsx | slips.pdf | slip-<empId>.pdf | ecr.txt | esi.xlsx | attendance.xlsx`)
- Test: `tests/reports.test.ts`, `tests/lock.test.ts`

**Interfaces:**
- Consumes: Payslip rows of a FINAL/LOCKED run, filtered by `employeeScope`.
- Produces: `buildEcrLines(rows: {uan:string; name:string; gross:number; pfWage:number; epsWage:number; edliWage:number; pfEmployee:number; eps:number; pfEmployerEpf:number; ncpDays:number; refund:number}[]): string` — EPFO ECR 2.0, one line per member, fields joined by `#~#`, lines by `\n`; members with `pfApplicable=false` excluded. `buildEsiRows(...)` → columns `IP Number, IP Name, No of Days, Total Monthly Wages, Reason Code, Last Working Day`. `buildSalarySheet(run, rows): Promise<Buffer>`; `buildSlipPdf(company, payslip, employee): Promise<Buffer>` (one employee per page; multi-employee PDF concatenates pages).

- [ ] **Step 1: Failing tests:**
  - ECR for first Task 5 case with UAN `100123456789`, name `Ravi Kumar` → exactly `100123456789#~#Ravi Kumar#~#16000#~#12000#~#12000#~#12000#~#1440#~#1000#~#440#~#0#~#0`.
  - ECR excludes a row whose UAN is empty and reports it in a `missingUan` list shown on screen.
  - ESI rows: first Task 5 case with IP `1234567890` → `{IP Number:'1234567890', IP Name:'Ravi Kumar', No of Days:30, Total Monthly Wages:16000, Reason Code:'', Last Working Day:''}`; an employee over the ₹21,000 ceiling is excluded from the file and returned in an `outOfCoverage` list shown on screen; a left employee (DOL in month) gets Reason Code `2` and Last Working Day = DOL.
  - Download routes return 400 for a DRAFT run (compliance files only from FINAL/LOCKED).
  - Lock: after `lockRun`, attendance save action and loan edit for that month throw `MonthLockedError`.
- [ ] **Step 2:** Run, FAIL. **Step 3:** Implement. **Step 4:** PASS; manual: open a slip PDF and salary sheet, check totals match the run page.
- [ ] **Step 5:** Commit `feat: salary sheet, slips, ECR, ESI, registers`.

### Task 8: eSSL device push (ADMS / iClock)

**Files:**
- Create: `src/app/iclock/cdata/route.ts`, `src/app/iclock/getrequest/route.ts`, `src/lib/essl/parse.ts`, `src/app/(app)/devices/page.tsx` (Admin: list device serials seen, last contact, unmapped device user IDs), plus `Device` model (serial, name, lastSeen) via migration `add_device`
- Test: `tests/essl-parse.test.ts`

**Interfaces:**
- Consumes: `rebuildDays`.
- Produces: `parseAttlog(body:string): {deviceUserId:string; timestamp:string}[]` — ATTLOG body lines are tab-separated `PIN\tYYYY-MM-DD HH:MM:SS\tstatus\tverify...`. `GET /iclock/cdata?SN=...` replies with the option block (`GET OPTION FROM: <SN>\nATTLOGStamp=None\n...Realtime=1\n`); `POST /iclock/cdata?SN=...&table=ATTLOG` stores punches and replies `OK: <count>`; `GET /iclock/getrequest` replies `OK`. Unknown SN is recorded but punches from devices not enabled by Admin are ignored.

- [ ] **Step 1: Failing tests:** two-line ATTLOG body → two records with PIN `10` and `2026-12-02 09:10:00`; blank lines ignored; duplicate punch (same employee, same timestamp) stored once (unique index `Punch(employeeId,timestamp)`); unmapped PIN goes to the unmapped list, not an error.
- [ ] **Step 2:** Run, FAIL. **Step 3:** Implement; after storing, call `rebuildDays` for affected employee/date (skips locked months). **Step 4:** PASS; manual: `curl -X POST "http://localhost:3000/iclock/cdata?SN=TEST1&table=ATTLOG" --data-binary $'10\t2026-12-02 09:10:00\t0\t15'` → `OK: 1`, punch visible on attendance page.
- [ ] **Step 5:** Commit `feat: eSSL ADMS punch sync`.

### Task 9: Dashboard and run instructions

**Files:**
- Create/Modify: `src/app/(app)/page.tsx`, `README.md`

**Interfaces:**
- Consumes: `employeeScope`, run and attendance queries.

- [ ] **Step 1:** Dashboard cards (scoped): active employees, today present/absent/MP, last payroll gross/net/PF/ESI totals, loans outstanding, employees missing UAN/ESI IP. Same page for both roles.
- [ ] **Step 2:** README: install (`npm i`, `npx prisma migrate deploy`, `npm run db:seed`, `npm run build && npm start`), first login, backup (copy `prisma/dev.db`), eSSL device setup (Comm → Cloud/ADMS server = PC IP, port 3000), switching to MySQL (change provider + `DATABASE_URL`).
- [ ] **Step 3:** `npm test` all PASS; `npm run build` succeeds.
- [ ] **Step 4:** Commit `feat: dashboard and setup docs`.
