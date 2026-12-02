# Lavanya ERP — Payroll (PF/ESI employees) — Design

Date: 2026-12-02 · Status: approved by owner

## Intent

A payroll system for a Punjab company to run attendance, monthly payroll, salary slips and PF/ESI/LWF compliance for its PF/ESI-covered employees (~60 today). Two roles: **Admin** and **HR (non-admin)**. Built quickly; manual attendance first, eSSL face-machine sync next.

## Goals

- Employee master with Excel import/export.
- Attendance: manual entry first; eSSL machine punch sync (in/out) second.
- Shift rules: 8-hour shift by default; full day / half day / late / overtime configurable per shift.
- Monthly payroll run → salary sheet, PDF salary slips.
- Statutory deductions (all rates/ceilings are editable settings):
  - ESI: employee 0.75%, employer 3.25%, on gross wages, only when gross ≤ ₹21,000/month.
  - PF: employee 12%, employer 12% (3.67% EPF + 8.33% EPS), on Basic + DA capped at ₹15,000.
  - Punjab Labour Welfare Fund: employee ₹5/month (employer share configurable).
- Loans and advances with monthly EMI deduction from payroll.
- Compliance outputs: PF ECR text file, ESI monthly contribution file, salary/attendance registers; monthly lock after payroll is final.
- Audit log: who changed what, when.

## Non-goals

- Income tax / TDS, Punjab Development Tax.
- Employee self-service portal, leave workflow approvals (leave is entered as attendance status).
- Multi-company.

## Anti-goals (hard rules)

- **One set of records.** There is exactly one attendance record and one payroll figure per employee per day/month. No role gets a separate editable copy of employees or attendance. Compliance files are always generated from the real payroll.
- A locked month cannot be silently changed; corrections are visible adjustments.

## Roles

| | Admin | HR |
|---|---|---|
| Sees | All employees | Employees with `pfEsiCovered = true` (live filter, always up to date) |
| Edits | Everything incl. settings, users | Everything for the employees they see; not settings/users |
| Dashboard | Same screens | Same screens, scoped |

Owner's current scope: only the ~60 PF/ESI employees will be imported, so both roles see the same list. The filter keeps HR correct if non-covered employees are added later.

## Approaches considered

1. **Laravel + MySQL** — originally chosen; dropped because PHP/MySQL are not installed on the dev machine and speed matters.
2. **Next.js + Prisma + SQLite (chosen, builder's call)** — Node is installed; SQLite needs no server; Prisma allows switching to MySQL/Postgres later by changing the provider.
3. Separate HR employee table copied from the main table — rejected: creates two diverging sets of attendance/pay records with filings built from the copy.

## Stack (builder's call)

Next.js (App Router, TypeScript), Tailwind, Prisma + SQLite, session auth with bcrypt-hashed passwords, `exceljs` for import/export, `pdfkit` (or `@react-pdf/renderer`) for slips, Vitest for payroll-calculation tests.

## Data model (outline)

- `User` (name, username, passwordHash, role ADMIN|HR)
- `Employee` (empCode, name, father name, DOB, gender, DOJ, DOL, department, designation, mobile, address, bank name/account/IFSC, PAN, Aadhaar, UAN, PF no., ESI IP no., pfEsiCovered, pfApplicable, esiApplicable, shiftId, active, deviceUserId for eSSL)
- `SalaryStructure` (employeeId, effectiveFrom, basic, da, hra, conveyance, otherAllowance, otRatePerHour or OT multiplier)
- `Shift` (name, start, end, fullDayHours=8, halfDayHours=4, graceMinutes, otAllowed, otAfterHours)
- `Punch` (employeeId, timestamp, source DEVICE|MANUAL, deviceSerial, createdBy)
- `AttendanceDay` (employeeId, date, inTime, outTime, workedMinutes, status P|A|HD|L|WO|H, otMinutes, remarks, manualOverride, editedBy) — derived from punches; manual edits are recorded in audit log
- `Holiday` (date, name)
- `Loan` (employeeId, type LOAN|ADVANCE, amount, emi, startMonth, balance, status) and `LoanRepayment` (loanId, payrollRunId, amount)
- `PayrollRun` (month, year, status DRAFT|FINAL|LOCKED, createdBy) and `Payslip` (one per employee per run: paidDays, earnings breakdown, OT pay, gross, pfEmployee, pfEmployer, eps, esiEmployee, esiEmployer, lwfEmployee, lwfEmployer, loanDeduction, advanceDeduction, otherDeduction, netPay)
- `Setting` (key/value: rates, ceilings, LWF amounts, company name/address/PF code/ESI code)
- `AuditLog` (userId, entity, entityId, field changes JSON, timestamp)

## Payroll calculation rules

- Paid days = present + half-days×0.5 + paid leave + weekly offs + holidays (month days basis; configurable to 26-day basis).
- Earned component = component × paidDays / daysInMonth.
- Gross = sum of earned components + OT pay.
- PF wage = min(earned Basic + DA, 15000) if pfApplicable. Employee PF = 12% of PF wage. Employer: EPS 8.33% of PF wage, EPF 3.67% (remainder).
- ESI: if esiApplicable and full-rate gross ≤ 21000 → employee 0.75%, employer 3.25% of gross (excluding OT per setting). Employee ESI rounded up to next rupee.
- LWF: ₹5 employee per month (setting).
- Loan/advance EMI deducted while balance > 0 (capped at balance).
- Net = gross − all deductions. All rounding to nearest rupee unless noted.

## eSSL integration (phase 2)

Most eSSL/ZKTeco face devices support ADMS "push" (iClock protocol): configure the device's server address to the app; it posts punches to `/iclock/cdata`. App maps device user ID → employee and stores `Punch`. Fallback: import from eTimeTrackLite export / CSV. Needs the device model to confirm.

## Build order

1. Project setup, auth, roles, users.
2. Employee master + Excel import/export (template download).
3. Shifts, holidays, manual attendance (daily grid + monthly grid), attendance from punches.
4. Settings, salary structures, payroll run + calculation engine (tested).
5. Loans and advances.
6. Salary sheet (Excel), salary slips (PDF), PF ECR, ESI file, registers, month lock.
7. eSSL ADMS endpoint + device mapping.
8. Dashboard (headcount, today's attendance, last payroll totals).

## Left to the builder

UI layout, component choices, exact file formats of ECR/ESI (follow current EPFO ECR 2.0 and ESIC upload templates), default admin seed credentials (must be changed on first login).
