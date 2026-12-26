# Names, Departments and Designations in Hindi and Punjabi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show each employee's name, father's name, department and designation in Hindi or Punjabi wherever the app shows them in that language, filled automatically, correctable, English when missing.

**Architecture:** Four nullable columns per employee (Admin and HR tables) plus a `Term` table. A pure transliterator fills empty names; a pure display helper picks the language with English fallback; routes and pages call the helper at the point of output. Search and sort stay on English.

**Tech Stack:** Next.js 15 App Router, React 19, Prisma 6 + SQLite, ExcelJS, pdfkit (existing Noto fonts via `drawText`), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-26-names-translation-design.md`

## Global Constraints

- Missing Punjabi shows English, not Hindi. Missing Hindi shows English.
- A name somebody typed is never overwritten by the app.
- Stays English: employee code, bank, IFSC, UAN and numbers, address, ECR and ESI files, names sent to the eSSL machine, search and sort.
- No network calls; no new npm package.
- Digits stay 0–9.
- Admin's tables and HR's tables stay separate; HR edits only HR's copies.
- New UI text goes in `src/i18n/messages/*.ts` with en, hi (Devanagari) and pa (Gurmukhi); `tests/i18n.test.ts` and the raw-English check must stay green.
- Hand-written migration folder `prisma/migrations/20261226090000_names_translation`; never `prisma migrate dev` on `prisma/dev.db`.
- Keep each file's line endings (edit with `newline=""`).
- Never use real worker data from `NOV 26.pdf` in tests or fixtures.

## Review Focus

1. English name changed after the app filled the Hindi one: the Hindi follows; a typed Hindi stays. (Task 4)
2. Excel import where the Hindi columns are absent, or present but empty: stored values stay. (Task 5)
3. Department written "production " or "PRODUCTION" matches the "Production" row. (Task 3)
4. Names with initials, dots, hyphens or digits ("A.K. SHARMA", "RAM-2"): no crash, initials kept readable. (Task 1)
5. A register PDF (Calibri grid) with a Hindi name renders through the Noto fallback without error. (Task 7)

---

### Task 1: Transliterator

**Files:**
- Create: `src/lib/names/transliterate.ts`
- Test: `tests/names-transliterate.test.ts`

**Interfaces:**
- Produces: `transliterate(en: string, lang: "hi" | "pa"): string` — empty/blank in → `""`.

Approach: split on spaces; each word upper-cased and looked up in a word list `WORDS: Record<string, { hi: string; pa: string }>` (frequent name parts: KUMAR, SINGH, PRASAD, RAM, LAL, DEV, CHAND, SHARMA, GUPTA, YADAV, RAJESH, SURESH, MAHESH, RAMESH, DINESH, MUKESH, KHAN, SAH, PAL, DAS, NATH, DEVI, KAUR, SHUKLA, MISHRA, PANDEY, VERMA, SAHNI, JEET, PREET, …). Unknown word → rule transliteration to Devanagari (greedy longest match: chh, kh, gh, ch, jh, th, dh, ph, bh, sh, aa, ee, ii, oo, uu, ai, au, ou; inherent `a` between consonants; word-final `a` → ा; `n`/`m` before a consonant → ं; consonant clusters joined with ्), then Devanagari → Gurmukhi by a character table (्र → ੍ਰ, ं → ੰ after inherent/ਿ/ੁ else ਂ). A word of 1–2 letters, or one with `.`/digits, keeps letters as initials: each letter → its spoken form (A → ए / ਏ, K → के / ਕੇ), punctuation and digits unchanged.

- [ ] **Step 1: Write the failing tests** — `transliterate.test`:
  - `transliterate("SHANKAR PRASAD","hi") === "शंकर प्रसाद"`, `("SHANKAR PRASAD","pa") === "ਸ਼ੰਕਰ ਪ੍ਰਸਾਦ"`
  - `("ram kumar","hi") === "राम कुमार"`, `("SUKHDEV SINGH","pa") === "ਸੁਖਦੇਵ ਸਿੰਘ"`
  - rule words: `("MOHAN","hi") === "मोहन"`, `("DEEPAK","hi") === "दीपक"`, `("DEEPAK","pa") === "ਦੀਪਕ"`
  - `("", "hi") === ""`, `("  ","pa") === ""`
  - Review Focus 4: `("A.K. SHARMA","hi")` does not throw, ends with `"शर्मा"`; `("RAM-2","hi")` contains `"2"`
  - every char of a Hindi result is Devanagari, space, digit or punctuation; Punjabi likewise Gurmukhi (run over a list of 20 common names)
- [ ] **Step 2:** `npx vitest run tests/names-transliterate.test.ts` → FAIL (module missing)
- [ ] **Step 3:** Implement `transliterate` in `src/lib/names/transliterate.ts`
- [ ] **Step 4:** Run the test → PASS
- [ ] **Step 5:** Commit `feat: transliterate English names to Hindi and Punjabi, offline`

### Task 2: Database fields and Term table

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20261226090000_names_translation/migration.sql`
- Test: `tests/names-schema.test.ts`

**Interfaces:**
- Produces: `Employee` and `HrEmployee` fields `nameHi`, `namePa`, `fatherNameHi`, `fatherNamePa` (`String?`); model `Term { id Int @id @default(autoincrement()); kind String; en String; hi String?; pa String?; @@unique([kind, en]) }`. `kind` is `"department"` or `"designation"`; `en` stored trimmed and lower-cased (the key), display English comes from the employee's own value.

- [ ] **Step 1: Write the failing test** — creates an Employee and an HrEmployee with all four fields and reads them back; creates two `Term` rows and expects a second `create` with the same `kind`+`en` to reject.
- [ ] **Step 2:** Run → FAIL (unknown field)
- [ ] **Step 3:** Edit schema; write `migration.sql` (`ALTER TABLE "Employee" ADD COLUMN "nameHi" TEXT;` ×4, same for `"HrEmployee"`, `CREATE TABLE "Term" (...)`, `CREATE UNIQUE INDEX "Term_kind_en_key" ON "Term"("kind","en");`); `npx prisma generate` (stop any running server first)
- [ ] **Step 4:** Run → PASS; also `npx prisma migrate deploy` against a scratch copy of `prisma/try.db` succeeds
- [ ] **Step 5:** Commit `feat: Hindi and Punjabi name fields and a list of department and designation words`

### Task 3: Display helper

**Files:**
- Create: `src/lib/names/display.ts`
- Test: `tests/names-display.test.ts`

**Interfaces:**
- Consumes: `Term` (Task 2)
- Produces:
  - `type Terms = Map<string, { hi: string | null; pa: string | null }>` keyed `` `${kind}:${en}` `` with `en` trimmed lower-case
  - `TERM_WORDS: Record<string, { hi: string; pa: string }>` common department/designation words, lower-case keys (production, packing, store, quality, maintenance, office, accounts, dispatch, admin, worker, helper, operator, supervisor, manager, fitter, welder, electrician, driver, peon, guard, accountant, clerk, …)
  - `loadTerms(): Promise<Terms>` — dictionary entries, then saved `Term` rows on top (a saved row replaces the dictionary one, nulls included)
  - `termIn(lang: Lang, kind: "department" | "designation", en: string | null, terms: Terms): string | null`
  - `type PersonNames = { name: string; fatherName?: string | null; department?: string | null; designation?: string | null; nameHi?: string | null; namePa?: string | null; fatherNameHi?: string | null; fatherNamePa?: string | null }`
  - `personIn<T extends PersonNames>(lang: Lang, p: T, terms: Terms): T` — same object shape with `name`, `fatherName`, `department`, `designation` replaced; English when the translation is empty
  - `localizeRows<T extends PersonNames>(rows: T[], langOf: (r: T) => Lang, terms: Terms): T[]`

- [ ] **Step 1: Write the failing tests:**
  - `personIn("hi", {name:"RAM", nameHi:"राम"}, terms).name === "राम"`; `"en"` → `"RAM"`
  - `personIn("pa", {name:"RAM", nameHi:"राम", namePa:null}, terms).name === "RAM"` (Punjabi missing → English, not Hindi)
  - father's name the same three cases
  - `termIn("hi","department","Production", await loadTerms()) === "उत्पादन"` from the dictionary
  - Review Focus 3: `" production "` and `"PRODUCTION"` give the same
  - a saved `Term` with `hi: null` for production → English `"Production"` (saved empty beats dictionary)
  - unknown department `"Tool Room"` → `"Tool Room"`; `null` → `null`
- [ ] **Step 2:** Run → FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** Run → PASS
- [ ] **Step 5:** Commit `feat: show names and departments in the chosen language, English when missing`

### Task 4: Filling names on save, import and HR generate

**Files:**
- Create: `src/lib/names/fill.ts`
- Modify: `src/app/(app)/employees/actions.ts` (`saveEmployee`, both sides), `src/lib/excel/applyImport.ts`, `src/lib/hr/generate.ts`, `src/lib/validation/employee.ts`
- Test: `tests/names-fill.test.ts`

**Interfaces:**
- Consumes: `transliterate` (Task 1)
- Produces:
  - `type NameFields = { nameHi: string | null; namePa: string | null; fatherNameHi: string | null; fatherNamePa: string | null }`
  - `nameFieldsFor(prev: { name: string; fatherName: string | null } | null, next: { name: string; fatherName: string | null }, given: Partial<NameFields>): NameFields` — per field: a non-empty `given` value is kept, unless it equals the app's own guess for `prev`'s English and that English changed (then the new guess); an empty or missing value becomes the guess for `next`; a missing father's name gives `null` unless typed
  - `fillMissingNames(side: "ADMIN" | "HR"): Promise<number>` — fills only null/empty fields, returns how many employees changed
- `employeeSchema` accepts the four optional strings (trimmed, empty → null).
- HR generate copies the admin employee's four fields; empty ones are filled by `nameFieldsFor`.

- [ ] **Step 1: Write the failing tests:**
  - new employee "SHANKAR PRASAD", nothing given → `nameHi "शंकर प्रसाद"`, `namePa "ਸ਼ੰਕਰ ਪ੍ਰਸਾਦ"`
  - typed `nameHi "शंकर प्रशाद"` kept on save, and kept when the English name changes
  - Review Focus 1: prev "RAM KUMAR" with `nameHi` = its guess, English changed to "RAM KUMAR SINGH" → `nameHi "राम कुमार सिंह"`
  - no father's name → both father fields null; typed father Hindi with no English kept
  - `fillMissingNames("ADMIN")` fills a null employee, leaves a typed one, returns 1; `"HR"` touches only HrEmployee
  - `generateHrEmployees()` gives the HR copy the admin's typed Hindi name
  - admin Excel import of a new row fills the names (columns absent)
- [ ] **Step 2:** Run → FAIL
- [ ] **Step 3:** Implement `fill.ts`; call `nameFieldsFor` in `saveEmployee` (load prev by id), in `applyEmployeeImport` (prev = existing row), in `generateHrEmployees`
- [ ] **Step 4:** Run this test and `tests/salary-import.test.ts tests/hr-generate.test.ts` → PASS
- [ ] **Step 5:** Commit `feat: Hindi and Punjabi names fill themselves and never overwrite a typed one`

### Task 5: Employee form, Excel columns, fill button

**Files:**
- Modify: `src/app/(app)/employees/EmployeeForm.tsx`, `src/lib/excel/employees.ts`, `src/app/api/employees/export/route.ts`, `src/app/(app)/employees/page.tsx` (button), `src/app/(app)/employees/actions.ts` (`fillMissingNamesAction`), `src/i18n/messages/employees.ts`
- Test: `tests/names-excel.test.ts`

**Interfaces:**
- Consumes: `nameFieldsFor`, `fillMissingNames` (Task 4)
- Produces: Excel columns `"Name (Hindi)"`, `"Name (Punjabi)"`, `"FatherName (Hindi)"`, `"FatherName (Punjabi)"`, placed after `"FatherName"` in `EMPLOYEE_COLUMNS` and `SHEET_COLUMNS`, mapped to the four fields; form fields with the same names in the Personal tab; message keys `emp.nameHi`, `emp.namePa`, `emp.fatherNameHi`, `emp.fatherNamePa`, `emps.fillNames`, `emps.namesFilled` (`{n}`).

- [ ] **Step 1: Write the failing tests:**
  - export of an employee with Hindi/Punjabi names has the four headers and values
  - import with `Name (Hindi)` = "राम" stores it
  - Review Focus 2: re-import without the four columns keeps stored values; with the columns present but cells empty keeps them too
  - the template's example row has the four columns (filled with the example name's guesses)
- [ ] **Step 2:** Run → FAIL
- [ ] **Step 3:** Implement columns, form fields (with `lang` hints `lang="hi"`/`lang="pa"` on inputs), the button on the Employees page (Admin and HR, each its own list), messages in en/hi/pa
- [ ] **Step 4:** Run this test, `tests/i18n.test.ts`, the raw-English test → PASS
- [ ] **Step 5:** Commit `feat: Hindi and Punjabi names on the employee page and in the employee Excel`

### Task 6: Settings list of departments and designations

**Files:**
- Create: `src/lib/names/terms.ts`
- Modify: `src/app/(app)/settings/page.tsx` (panel + server action), `src/i18n/messages/admin.ts`
- Test: `tests/names-terms.test.ts`

**Interfaces:**
- Consumes: `TERM_WORDS`, `loadTerms` (Task 3), `Term` (Task 2)
- Produces:
  - `type TermRow = { kind: "department" | "designation"; en: string; hi: string; pa: string }` (`en` = English as employees write it, first seen spelling)
  - `termRows(): Promise<TermRow[]>` — every distinct department and designation of Employee and HrEmployee plus saved terms, sorted by kind then English; boxes show saved value, else dictionary, else `""`
  - `saveTerms(rows: TermRow[]): Promise<void>` — upsert by kind + lower-cased trimmed `en`; empty box stored as null
- Admin only. Message keys `set.terms`, `set.termsHint`, `set.termsSaved`, `set.department`, `set.designation`.

- [ ] **Step 1: Write the failing tests:** employees with department "Production" and "production " give one row with hi "उत्पादन"; a saved hi "निर्माण" then shows; saving an empty pa stores null and `termIn("pa", …)` gives English; unknown "Tool Room" row has empty boxes
- [ ] **Step 2:** Run → FAIL
- [ ] **Step 3:** Implement and add the panel (a table: English, Hindi, Punjabi, one Save button)
- [ ] **Step 4:** Run this test and `tests/i18n.test.ts` → PASS
- [ ] **Step 5:** Commit `feat: Settings lists departments and designations with their Hindi and Punjabi words`

### Task 7: Slips, salary sheet and registers

**Files:**
- Modify: `src/app/api/payroll/[runId]/[kind]/route.ts` (slips: each slip's lang; salary sheet and FORM-1: `getLang()`), `src/lib/reports/companyData.ts` (`loadWages` and `loadPeople` select the four fields), `src/app/api/reports/company/[kind]/route.ts`, `src/app/api/reports/attendance/route.ts`
- Test: `tests/names-outputs.test.ts`

**Interfaces:**
- Consumes: `loadTerms`, `localizeRows`, `personIn` (Task 3)
- ECR and ESI keep `p.employee.name` (English).

- [ ] **Step 1: Write the failing tests** (session mock as in `tests/reports-lang.test.ts`, language cookie "hi"):
  - salary sheet xlsx has the Hindi name of an employee with `nameHi`, and the English name of one without
  - Monthly Performance xlsx has the Hindi name and the Hindi designation from the dictionary
  - FORM-1 xlsx has the Hindi father's name
  - a slip row for a worker with slip language "pa" gets the Punjabi name, one with "en" the English
  - ECR text keeps the English name
  - Review Focus 5: `gridToPdf` of Monthly Performance with a Hindi name resolves to a PDF buffer that contains a Noto Devanagari font name
- [ ] **Step 2:** Run → FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** Run this test and `tests/reports-lang.test.ts tests/company-sheets.test.ts tests/reports.test.ts` → PASS
- [ ] **Step 5:** Commit `feat: slips, salary sheet and registers print names and departments in their language`

### Task 8: Screens

**Files:**
- Modify: `src/app/(app)/employees/page.tsx`, `src/app/(app)/employees/[id]/page.tsx` (header), `src/app/(app)/attendance/page.tsx` + `DayRow.tsx`, `src/app/(app)/attendance/monthly/page.tsx`, `src/app/(app)/attendance/exceptions/page.tsx`, `src/app/(app)/payroll/[runId]/page.tsx`, `src/app/(app)/loans/page.tsx`, `src/app/(app)/page.tsx` + `src/lib/gate.ts` / `src/lib/essl/today.ts` name fields
- Test: browser check (below); existing suite

**Interfaces:**
- Consumes: `loadTerms`, `personIn` (Task 3) with `lang` from `getT()`
- Search boxes and ordering keep the English name (`orderBy: { empCode }` / name unchanged). Avatar initials use the shown name.

- [ ] **Step 1:** Map each loaded person through `personIn(lang, p, terms)` right before render; keep `empCode` visible next to every translated name
- [ ] **Step 2:** `npx tsc --noEmit -p .` and the full suite → PASS
- [ ] **Step 3: Browser check** on a scratch copy of `prisma/try.db` (`next start -p 8082`, scratch admin user): run "Fill missing Hindi/Punjabi names", switch to हिं — Employees list, employee header, Attendance, Monthly grid, Payroll run show Hindi names; ਪੰ shows Punjabi; EN English; a department with an empty Punjabi box shows English. No console errors. Stop the server, delete the copy.
- [ ] **Step 4:** Commit `feat: screens show names and departments in the chosen language`

### Closing

- [ ] Docs: add a short "Names in Hindi and Punjabi" section to `README.md` (where to correct a name, the Settings list, Excel columns).
- [ ] `npx vitest run`, `npx tsc --noEmit -p .`, `npx eslint src tests`, `npx next build` → all pass.
- [ ] Final whole-branch review.
