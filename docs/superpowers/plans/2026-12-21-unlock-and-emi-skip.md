# Unlock a Locked Month and Skip a Loan EMI: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two additions:
- The admin can unlock a locked payroll month back to Draft, giving a reason.
- Admin and HR can skip one loan's EMI for one month on a draft payroll sheet.

**Architecture:**
- **Skips:** a skip is a row in `LoanSkip` (admin loans) or `HrLoanSkip` (HR loans). `emiDue` returns 0 for a skipped month, so every existing caller (draft calculation, finalize check, repayments) respects it once its loan query includes `skips`.
- **Unlock:** unlock reuses what reopen does: give back the recovered EMIs, then set the run to Draft. A shared helper does that, and the reason goes into the audit log.

**Tech Stack:** Next.js 15 App Router (server actions), Prisma 6 + SQLite, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-21-unlock-and-emi-skip-design.md`

## Global Constraints

- Unlock is admin-only. Anyone else gets `ForbiddenError` ("Only an admin can do this.").
- Unlock needs a reason of at least 5 characters, after trimming.
- Unlock goes Locked → Draft in one step. Recovered EMIs go back to their loans and `finalizedAt` is cleared, the same as `reopenRun`.
- A skip is allowed only while that month's run (on the user's side: admin `PayrollRun`, HR `HrPayrollRun`) is Draft or does not exist. Otherwise throw `RunStateError` saying to reopen or unlock first.
- A skip never changes `balance`. The loan just runs one month longer.
- One skip per loan per month: unique (`loanId`, `month`), with month as `"YYYY-MM"`.
- HR has no lock or unlock.
- Line endings: keep each file's existing endings. Some files in `src/lib/attendance` are CRLF. Check `git diff --stat` before committing: a whole-file diff means the endings changed.
- Don't commit `tsconfig.tsbuildinfo` or `NOV 26.pdf`.

## Review Focus

1. **Skipping the last EMI of a nearly-paid loan.** If the balance is below the EMI, the skip still gives 0 and the loan stays OPEN with its balance. Test in Task 1.
2. **Skip, then reopen a Final month, then finalize again.** Finalize's "loans changed after this draft" check must not fire falsely, because the loan query for finalize includes `skips`. Test in Task 2.
3. **Unlocking when a later month is already Final.** The earlier month's repayments are given back, and the later month's repayments and balances are untouched. Test in Task 3.
4. **An HR user posting a skip for an admin-side loan id, or the reverse.** The side comes from the user's role, never from the form, so the id is looked up only in that side's table: not found means rejected. Test in Task 2.
5. **Undoing a skip after the month was finalized.** Rejected by the same guard as adding one. Test in Task 2.

---

### Task 1: Skip tables and `emiDue` honours skips

**Files:**
- Modify: `prisma/schema.prisma`: add `LoanSkip` and `HrLoanSkip`, plus back-relations `skips` on `Loan` and `HrLoan`.
- Create: migration via `npx prisma migrate dev --name loan_skip`. Run it against `prisma/test.db` or a scratch copy. **Never** run `migrate dev` against `dev.db`, which is the real data. `npm start` applies it there with `migrate deploy`.
- Modify: `src/lib/loans.ts`
- Test: `tests/loans.test.ts`

**Interfaces:**
- Produces:
  - Prisma models:
    - `LoanSkip { id Int @id @default(autoincrement()); loanId Int; loan Loan @relation(..., onDelete: Cascade); month String; reason String?; createdBy Int?; createdAt DateTime @default(now()); @@unique([loanId, month]) }`
    - `HrLoanSkip`: the same, related to `HrLoan`.
  - `emiDue(loan: { emi: number; balance: number; startMonth: string; status: string; skips?: { month: string }[] }, ym: string): number`. Returns 0 when `skips` contains `ym`; otherwise behaves as today.

- [ ] **Step 1: Write the failing tests** in `tests/loans.test.ts`:

```ts
it("a skipped month gives no EMI", () => {
  expect(emiDue({ emi: 1000, balance: 5000, startMonth: "2026-10", status: "OPEN", skips: [{ month: "2026-12" }] }, "2026-12")).toBe(0);
});
it("other months still give the EMI when one month is skipped", () => {
  expect(emiDue({ emi: 1000, balance: 5000, startMonth: "2026-10", status: "OPEN", skips: [{ month: "2026-12" }] }, "2027-01")).toBe(1000);
});
it("skipping the last, smaller EMI gives 0 and leaves the balance due later", () => {
  const loan = { emi: 1000, balance: 400, startMonth: "2026-10", status: "OPEN", skips: [{ month: "2026-12" }] };
  expect(emiDue(loan, "2026-12")).toBe(0);
  expect(emiDue(loan, "2027-01")).toBe(400);
});
```

- [ ] **Step 2: Run** `npx vitest run tests/loans.test.ts`. Expected: the 3 new tests FAIL, because the first and third return 1000 or 400.
- [ ] **Step 3: Add the models and migration, then implement the skip check in `emiDue`.**
- [ ] **Step 4: Run** `npx vitest run tests/loans.test.ts`, then `npx tsc --noEmit`. Expected: PASS, no type errors.
- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations src/lib/loans.ts tests/loans.test.ts
git commit -m "feat: loan EMI can be skipped for a month (LoanSkip, HrLoanSkip)"
```

---

### Task 2: Record and undo a skip; payroll runs respect skips

**Files:**
- Create: `src/lib/payroll/skip.ts`
- Modify:
  - `src/lib/payroll/run.ts`: in `createOrRefreshRun` and `finalizeRun`, loans include `skips: true`.
  - `src/lib/hr/payroll.ts`: the same in `createOrRefreshHrRun` and `finalizeHrRun`.
- Test: `tests/emi-skip.test.ts` (new). Use year 2031 so no other test file shares these runs.

**Interfaces:**
- Consumes: `emiDue` and the skip models (Task 1); `createOrRefreshRun` and `createOrRefreshHrRun`; `RunStateError`; `ym(year, month)` from `run.ts`.
- Produces: `setEmiSkip(input: { loanId: number; month: string; skip: boolean; reason?: string | null }, user: { id: number; role: "ADMIN" | "HR" }): Promise<void>`.
  - The side comes from `user.role`: HR → `HrLoan` / `HrLoanSkip` / `HrPayrollRun`; ADMIN → `Loan` / `LoanSkip` / `PayrollRun`.
  - `month` must match `^\d{4}-\d{2}$`. The loan must exist on that side and be OPEN.
  - If that month's run on that side has status FINAL or LOCKED, throw `RunStateError("This month is finalized. Reopen it (or unlock it) before skipping an EMI.")`.
  - `skip: true` upserts the skip row. `skip: false` deletes it, and does nothing if it is absent.
  - Audit: entity `"LoanSkip"` or `"HrLoanSkip"`, entityId the loan id, with `{ month, skip, reason }`.
  - If a DRAFT run exists for that month, recalculate it: `createOrRefreshRun` or `createOrRefreshHrRun`.

- [ ] **Step 1: Write the failing tests** in `tests/emi-skip.test.ts`:
  - Setup:
    - Use `employeeWithSalary` from `payroll-run.test.ts` (copy it locally), so the salary covers the EMI.
    - Admin loan: amount 10000, EMI 1000, start `"2031-01"`.
    - HR side: an `hrEmployee` with an `hrSalaryStructure`, and an `hrLoan` with the same figures.

```ts
it("skipping an EMI on a draft gives that loan 0 on the slip", async () => {
  const run = await createOrRefreshRun(2031, 1, ADMIN);
  await setEmiSkip({ loanId, month: "2031-01", skip: true, reason: "asked to skip" }, ADMIN);
  const slip = await prisma.payslip.findFirstOrThrow({ where: { runId: run.id, employeeId: empId } });
  expect(slip.loanDeduction).toBe(0);
});
it("finalizing a month with a skip records no repayment and keeps the balance", async () => {
  const run = await prisma.payrollRun.findUniqueOrThrow({ where: { year_month: { year: 2031, month: 1 } } });
  await finalizeRun(run.id, ADMIN); // must not throw "Loans … changed after this draft"
  expect(await prisma.loanRepayment.count({ where: { loanId } })).toBe(0);
  expect((await prisma.loan.findUniqueOrThrow({ where: { id: loanId } })).balance).toBe(10000);
});
it("a skip cannot be added or undone while the month is finalized", async () => {
  await expect(setEmiSkip({ loanId, month: "2031-01", skip: false }, ADMIN)).rejects.toThrow(/Reopen it/);
});
it("after reopening, undoing the skip brings the EMI back", async () => {
  const run = await prisma.payrollRun.findUniqueOrThrow({ where: { year_month: { year: 2031, month: 1 } } });
  await reopenRun(run.id, ADMIN);
  await setEmiSkip({ loanId, month: "2031-01", skip: false }, ADMIN);
  const slip = await prisma.payslip.findFirstOrThrow({ where: { runId: run.id, employeeId: empId } });
  expect(slip.loanDeduction).toBe(1000);
});
it("an HR user cannot skip an admin loan", async () => {
  await expect(setEmiSkip({ loanId, month: "2031-02", skip: true }, HR)).rejects.toThrow();
});
it("HR's draft respects a skip on an HR loan", async () => {
  const run = await createOrRefreshHrRun(2031, 3, HR);
  await setEmiSkip({ loanId: hrLoanId, month: "2031-03", skip: true }, HR);
  const slip = await prisma.hrPayslip.findFirstOrThrow({ where: { runId: run.id, hrEmployeeId: hrEmpId } });
  expect(slip.loanDeduction).toBe(0);
});
```

- [ ] **Step 2: Run** `npx vitest run tests/emi-skip.test.ts`. Expected: FAIL, because `setEmiSkip` does not exist.
- [ ] **Step 3: Implement `setEmiSkip`, and add `skips: true` to the four loan queries.**
- [ ] **Step 4: Run** `npx vitest run tests/emi-skip.test.ts tests/payroll-run.test.ts`. Expected: all PASS.
- [ ] **Step 5: Commit**

```bash
git add src/lib/payroll/skip.ts src/lib/payroll/run.ts src/lib/hr/payroll.ts tests/emi-skip.test.ts
git commit -m "feat: skip or restore one loan's EMI for a month on a draft payroll"
```

---

### Task 3: Unlock a locked month (admin)

**Files:**
- Modify: `src/lib/payroll/run.ts`
- Test: `tests/payroll-run.test.ts`, in a new `describe("unlock")` block using year 2032.

**Interfaces:**
- Consumes: `lockRun`, `finalizeRun`, `reopenRun`, `audit`.
- Produces:
  - `unlockRun(runId: number, user: U, reason: string): Promise<void>`
    - Non-ADMIN → `ForbiddenError`.
    - Status not LOCKED → `RunStateError("Only a locked month can be unlocked.")`.
    - `reason.trim().length < 5` → `RunStateError("Write why you are unlocking (at least 5 characters).")`.
    - Otherwise it does exactly what `reopenRun`'s transaction does, then calls `audit(user.id, "PayrollRun", runId, "UPDATE", { status: "DRAFT", unlocked: true, reason: reason.trim() })`.
  - Extract the shared give-back-and-set-Draft transaction into a private `returnToDraft(runId: number): Promise<void>`, used by both `reopenRun` and `unlockRun`.
  - `latestUnlock(runId: number): Promise<{ at: Date; by: string; reason: string } | null>`. It reads the newest `AuditLog` row with `entity "PayrollRun"`, that `entityId`, and `changes` containing `"unlocked":true`. `by` is the user's name.
  - `laterClosedMonths(year: number, month: number): Promise<string[]>`. Returns admin runs after this month with status FINAL or LOCKED, formatted with `monthName` from `@/lib/format` (for example `"December 2026"`) and ordered oldest first.

- [ ] **Step 1: Write the failing tests**
  - Setup: an employee with salary, a loan with EMI 1000 starting `"2032-01"`, then run, finalize and lock 2032-01.

```ts
it("unlock needs a reason", async () => {
  await expect(unlockRun(runId, ADMIN, "  ok ")).rejects.toThrow(/at least 5/);
});
it("HR cannot unlock", async () => {
  await expect(unlockRun(runId, HR as never, "wrong punch")).rejects.toThrow(/Only an admin/);
});
it("unlocking returns the month to draft and gives the EMI back", async () => {
  await unlockRun(runId, ADMIN, "employee asked to skip EMI");
  expect((await prisma.payrollRun.findUniqueOrThrow({ where: { id: runId } })).status).toBe("DRAFT");
  expect((await prisma.loan.findUniqueOrThrow({ where: { id: loanId } })).balance).toBe(10000);
  expect(await prisma.loanRepayment.count({ where: { payrollRunId: runId } })).toBe(0);
  expect((await latestUnlock(runId))?.reason).toBe("employee asked to skip EMI");
});
it("only a locked month can be unlocked", async () => {
  await expect(unlockRun(runId, ADMIN, "again please")).rejects.toThrow(/Only a locked month/);
});
it("unlocking an earlier month leaves a later finalized month's repayment alone", async () => {
  // Setup: finalize + lock 2032-02 first, then finalize + lock 2032-03.
  // Then unlock 2032-02: balance = 10000 - 1000 (March only); March's repayment row still exists.
  // laterClosedMonths(2032, 2) equals ["March 2032"].
});
```

- [ ] **Step 2: Run** `npx vitest run tests/payroll-run.test.ts`. Expected: the new tests FAIL, because `unlockRun` does not exist.
- [ ] **Step 3: Implement `returnToDraft`, `unlockRun`, `latestUnlock` and `laterClosedMonths`, and make `reopenRun` use `returnToDraft`.**
- [ ] **Step 4: Run** `npx vitest run`. Expected: the whole suite passes.
- [ ] **Step 5: Commit**

```bash
git add src/lib/payroll/run.ts tests/payroll-run.test.ts
git commit -m "feat: admin can unlock a locked month back to draft, with a reason"
```

---

### Task 4: Screens: unlock form, Skip EMI on the draft sheet, skipped months on Loans

**Files:**
- Modify:
  - `src/app/(app)/payroll/actions.ts`: add `unlock(form)` and `skipEmi(form)`.
  - `src/app/(app)/payroll/[runId]/page.tsx`
  - `src/app/(app)/loans/page.tsx`

**Interfaces:**
- Consumes: `unlockRun`, `latestUnlock`, `laterClosedMonths` (Task 3); `setEmiSkip` (Task 2).
- Produces:
  - `unlock(form: FormData)`: reads `runId` and `reason`, and goes through `act()`, so errors show as `?error=` the same way as the other actions. Add `RunStateError` and `ForbiddenError` handling, which `friendly()` already covers.
  - `skipEmi(form: FormData)`: reads `runId`, `loanId`, `month`, and `skip` (`"1"` or `"0"`), calls `setEmiSkip`, and redirects back to the run page.

What the screens show:

- **Locked admin run, admin user:** a `<details>` disclosure labelled **"Unlock month"**, containing:
  - a reason textarea, required, `minLength={5}`
  - if `laterClosedMonths` is non-empty, the line *"December 2026 is already finalized. Changes here will not change it."* (each month named)
  - a confirm button **"Unlock and reopen as draft"**
- **Any run with a `latestUnlock`:** one muted line under the header: *"Unlocked by Admin on 21 Dec 2026: employee asked to skip EMI"*.
- **Draft run:**
  - In each row whose employee has an OPEN loan or advance with `emiDue` > 0 this month, or a skip this month, put a small **"Skip EMI"** `<details>` in the last cell.
  - Inside it, list each such loan as a form: type, EMI, and a button **"Skip this month"** or **"Undo skip"**.
  - On the HR side, query the `hrLoan` tables. Load loans with `skips` for the run's month in the page query.
- **Loans page:** in each loan row, under Start month, a muted line **"Skipped: Dec 2026, Feb 2027"** when the loan has skips. Format as `monthName` short, or `YYYY-MM` if no short form exists.

- [ ] **Step 1: Add the two actions and the page changes,** following the existing Forge classes (`btn sm`, `chip`, `notice`, `panel`) in these files.
- [ ] **Step 2: Run** `npx tsc --noEmit && npx vitest run`. Expected: no type errors, and the suite passes.
- [ ] **Step 3: Check in the browser.** Use the practice database: `$env:DATABASE_URL="file:./demo.db"; npm run build; npm start -- -p 8082`.
  - Run a month that has a loan.
  - Click Skip EMI: the row's Loan column becomes —, and the net goes up by the EMI.
  - Click Undo skip: the deduction comes back.
  - Finalize, then Lock.
  - Unlock with no reason: the browser blocks it. Unlock with a reason: the status is Draft and the unlock note shows.
  - On the Loans page, a skip shows as "Skipped: …".
  - Check the same skip flow as the `hr` user, if the demo database has one.
- [ ] **Step 4: Commit**

```bash
git add "src/app/(app)/payroll/actions.ts" "src/app/(app)/payroll/[runId]/page.tsx" "src/app/(app)/loans/page.tsx"
git commit -m "feat: unlock form and Skip EMI control on the payroll sheet; skipped months on Loans"
```
