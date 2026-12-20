# Unlock a locked month, and skip a loan EMI for one month

**Size:** small change. Approved in conversation on 2026-12-21. The client's items 1, 3, 4 and 5 (languages, HR attendance import, sample sheet, company format) come later as separate designs.

## Why

Payroll gets finalized and locked. Then an employee comes in the next day:

- "Don't cut my EMI this month."
- "My in/out time was wrong."
- "You forgot my advance."

Today nothing can fix this. A locked month can never be reopened, and a loan's EMI is cut every month from its start month with no way to skip one. The client wants the admin to be able to fix these.

## Today

- Admin payroll goes Draft → Final → Locked.
  - **Final → Draft** works ("Reopen as draft"): every EMI that finalize recovered goes back to its loan (`reopenRun`).
  - **Locked** never reopens (`reopenRun` throws `MonthLockedError`). Attendance edits for that month are also blocked (`assertMonthOpen`).
- HR payroll goes Draft → Final only. There is no HR lock, and HR can already reopen.
- `emiDue(loan, ym)` returns the EMI for every month from `startMonth` while the loan is open. There is no per-month exception.

## Design

### 1. Unlock (admin only)

- A locked admin run shows an **Unlock** button, to the admin only.
- It opens a small form. A **reason** is required, at least 5 characters.
- On confirm, the month goes **straight back to Draft**: Locked → Draft in one step. It reuses what reopen does: every recovered EMI is given back to its loan, those repayments are deleted, and `finalizedAt` is cleared.
- Attendance, loans and other deductions for that month become editable again. The admin fixes things, recalculates, finalizes, and locks again as usual.
- The unlock is written to the audit log with the reason. The run page shows the latest unlock: who, when, and the reason.
- **Later months (my call):** if a later month is already Final or Locked, the unlock form says so. It warns that changes to this month do not flow into those months, which keep their own figures. Loan balances stay correct whichever order months are reopened in, because a balance only ever moves by the repayments that are created or given back.

### 2. Skip a loan EMI for one month (admin and HR)

- New table per side: `LoanSkip` (admin) and `HrLoanSkip` (HR).
  - Fields: loan, month (`"2026-12"`), optional reason, who, and when.
  - Unique on (loan, month).
- `emiDue` returns 0 for a month that has a skip.
  - The balance is untouched, so the loan simply runs one month longer. Nothing else needs to move.
  - This applies to both types, LOAN and ADVANCE, and to one loan at a time: an employee with two loans can skip one and pay the other.
- **Where:** on a **draft** payroll sheet, each row that has a loan or advance deduction shows a small **Skip EMI** control. It lists that employee's loans with EMI due this month. Ticking one records the skip and recalculates the draft, and the slip shows that loan's deduction as 0.
  - The same row lets you **undo** the skip.
- **When:** only while that month's run is a Draft, or has no run yet. On a Final run, reopen first; on a Locked run, unlock first.
  - This keeps a finalized month's recovered EMIs and its skips consistent. Finalize already checks that loans did not change after the draft was calculated.
- The **Loans page** shows skipped months under each loan, such as "Skipped: Dec 2026".

## Non-goals

- No HR lock or unlock: HR runs never lock today.
- No automatic carry-forward of changes into later months.
- No partial EMI, like paying half this month. "Other deduction" and editing the loan's EMI already cover odd cases.

## Tests (the builder writes them first)

**`emiDue`**
- A skipped month gives 0.
- Other months give the EMI.

**Admin run**
- Skip → recalc gives that loan 0 on the slip.
- Finalize then creates no repayment for it, and the balance is unchanged.

**Unlock**
- From Locked it goes to Draft, repayments are returned, and the audit entry has the reason.
- It is rejected without a reason.
- It is rejected for a non-admin, and for a run that is not Locked.

**Skip guard**
- A skip is rejected while the month is Final or Locked.

**HR**
- HR's draft respects a skip the same way.

## Left to the builder

The exact look of the Skip EMI control and the unlock form. Follow the existing Forge styles on the payroll sheet.
