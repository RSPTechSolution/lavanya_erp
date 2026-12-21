# Hindi, Punjabi and English: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The app's screens, salary slips and Excel reports can be read in English, Hindi or Punjabi:
- each login picks its own language;
- each worker's slip prints in that worker's language.

**Architecture:**
- **Dictionary:** a hand-made dictionary (`src/i18n/`) with `{ en, hi, pa }` per phrase.
  - `t(lang, key, vars)` serves server code.
  - A React context serves client components.
- **Language choice:** the language lives on the user (`User.language`) and on each employee (`slipLanguage`), with company defaults in Settings.
- **Salary slip PDF:** draws text in runs, each run using the bundled Noto font for its script (Latin, Devanagari or Gurmukhi).

**Tech Stack:** Next.js 15 App Router, React 19, Prisma 6 + SQLite, pdfkit 0.21 (fontkit 3), ExcelJS, Vitest. No new runtime library, unless the shaping check in Task 2 fails; in that case harfbuzzjs is allowed.

**Spec:** `docs/superpowers/specs/2026-12-21-languages-design.md`

## Global Constraints

- **Language codes:** `en`, `hi`, `pa`. Display names: `English`, `हिन्दी`, `ਪੰਜਾਬੀ`. Anything else (null, `""`, `"fr"`) falls back:
  - user language falls back to Settings `ui.language`;
  - slip language falls back to Settings `slip.language`;
  - both settings default to `en`.
- **Digits:** numbers, amounts, dates and codes use 0–9 in every language. No Indian-script digits.
- **Government files never change:** the ECR text file and the ESI upload sheet stay byte-for-byte as today, in English, for every user language.
- **Import:** column headings and the sheet names `Employees` and `Attendance` stay in English.
- **Day codes:** P, A, HD, L, WO, H and MP stay in English on the screen grid and the Excel register. A legend in the user's language explains them.
- **Not translated:**
  - **Typed data:** names, addresses, remarks, department and shift names.
  - **Import row errors and field validation messages** from `src/lib/validation` and `src/lib/excel` stay English this round.
- **Fonts ship in the repo** (`assets/fonts/`, with `OFL.txt`). Nothing loads Hindi or Punjabi fonts from the internet.
- **Branch:** `build/languages` (from `build/payroll`).
- **Never:**
  - run `prisma migrate dev` against `prisma/dev.db`; use a scratch copy;
  - commit `NOV 26.pdf` or `tsconfig.tsbuildinfo`.
- **Line endings:** keep each file's own endings. `prisma/schema.prisma`, `src/lib/payroll/run.ts`, `src/app/(app)/payroll/[runId]/page.tsx`, `src/lib/excel/applyImport.ts` and `src/app/(app)/attendance/actions.ts` are CRLF. After each edit, check that `git diff --stat` shows a small diff.
- **Test years:** new DB tests use 2037; no other test file uses it.

## Review Focus

1. **A slip line that mixes scripts.** For example a Hindi label with an English name and IFSC, or a Punjabi name on an English slip. Each piece must print in a font that has its letters: no boxes, no blanks. Test in Task 2 (`splitRuns`) and Task 4.
2. **A bad or old language value.** For example `?lang=fr` on a slip link, `"xx"` stored on a user, or an empty Setting. Each falls back as the Global Constraints say, with no crash. Test in Task 1 and Task 4.
3. **A template downloaded by a Hindi user,** imported by an English user and the other way round. It imports with no header errors. Test in Task 8.
4. **An HR employee generated before this change.** The slip uses the company slip default. Running "Generate HR employees" fills an empty slip language from the source employee and never overwrites one HR has set. Test in Task 3.
5. **A user switches language,** then downloads the ECR or ESI file. The file is identical to the English one. Test in Task 7.

---

### Task 1: The dictionary and the language helpers

**Files:**
- Create:
  - `src/i18n/langs.ts`: `Lang`, `LANGS`, `LANG_NAMES`, `toLang`
  - `src/i18n/messages/*.ts`: one file per area (`common`, `nav`, `slip`, `attendance`, `payroll`, `employees`, `admin`, `reports`); this task needs `common` and `slip` only
  - `src/i18n/index.ts`: `t`, `monthIn`, `MESSAGES`
- Test: `tests/i18n.test.ts`

**Interfaces:**
- Produces:
  - `type Lang = "en" | "hi" | "pa"`
  - `const LANGS: readonly Lang[]`
  - `const LANG_NAMES: Record<Lang, string>`
  - `toLang(v: unknown, fallback: Lang): Lang`
    - accepts `en`/`hi`/`pa` in any case, plus `EN`/`HI`/`PA` and `English`/`Hindi`/`Punjabi`;
    - anything else returns `fallback`.
  - `type Phrase = { en: string; hi: string; pa: string }`. Each messages file is `export const X = { key: { en, hi, pa }, ... } satisfies Record<string, Phrase>`.
  - `MESSAGES` merges all areas into one object. Keys are prefixed by area, e.g. `"slip.netPay"`.
  - `type MsgKey = keyof typeof MESSAGES`
  - `t(lang: Lang, key: MsgKey, vars?: Record<string, string | number>): string`
    - replaces `{name}` placeholders;
    - an empty translation falls back to `en`.
  - `monthIn(lang: Lang, year: number, month: number): string`
    - `en` gives `December 2026`, `hi` gives `दिसंबर 2026`, `pa` gives `ਦਸੰਬਰ 2026`.

- [ ] **Step 1: Write failing tests** in `tests/i18n.test.ts`:
  - `toLang("HI","en") === "hi"`, `toLang("Punjabi","en") === "pa"`, `toLang("fr","pa") === "pa"`, `toLang(null,"en") === "en"`
  - `t("hi","slip.netPay") === "शुद्ध वेतन"` and `t("pa","slip.netPay") === "ਕੁੱਲ ਤਨਖਾਹ"`
  - `t("en","slip.paidDays",{ paid: 26, days: 31 }) === "26 of 31"`
  - `monthIn("hi",2026,12) === "दिसंबर 2026"`, `monthIn("pa",2026,12) === "ਦਸੰਬਰ 2026"`, `monthIn("en",2026,12) === "December 2026"`
  - **"every phrase has all three languages":** loop over `MESSAGES` and expect every `en`, `hi` and `pa` to be a non-empty string.
  - **"Hindi phrases are in Devanagari and Punjabi in Gurmukhi":**
    - every `hi` value containing letters contains a code point in U+0900–U+097F;
    - every `pa` value contains one in U+0A00–U+0A7F;
    - exception: values that are only abbreviations or placeholders (PF, ESI, UAN, OT, `{n}`).
- [ ] **Step 2: Run** `npx vitest run tests/i18n.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement the helpers.**
  - `common`: Save, Cancel, Download, Yes, No, the three language names, and the status names as `common.status.P`, `.A`, `.HD`, `.L`, `.WO`, `.H` and `.MP` (Present, Absent, Half day, Paid leave, Weekly off, Holiday, Missed punch).
  - `slip`: every fixed label on the slip today, read from `src/lib/reports/slipPdf.ts`:
    - the title `Salary slip · {month}`
    - Employee, Code, Department, UAN, ESI IP, Paid days, Bank, Account, IFSC
    - the earnings and deductions headings and every row name
    - Gross, Total deductions, Net pay
  - **Wording rule:** PF, ESI, UAN, IFSC, OT and LWF stay as abbreviations in every language.
- [ ] **Step 4: Run** `npx vitest run tests/i18n.test.ts && npx tsc --noEmit`. Expected: PASS, no type errors.
- [ ] **Step 5: Commit** `feat: dictionary for English, Hindi and Punjabi`

---

### Task 2: Bundled fonts and mixed-script PDF text (the shaping check)

**Files:**
- Create:
  - `assets/fonts/` with `NotoSans-Regular.ttf`, `NotoSans-Bold.ttf`, `NotoSansDevanagari-Regular.ttf`, `NotoSansDevanagari-Bold.ttf`, `NotoSansGurmukhi-Regular.ttf`, `NotoSansGurmukhi-Bold.ttf`, and `OFL.txt`. Source: the static TTFs from the notofonts GitHub releases (OFL 1.1); check the downloaded licence text.
  - `src/lib/reports/pdfText.ts`
- Test: `tests/pdf-text.test.ts`

**Interfaces:**
- Produces:
  - `type Script = "latin" | "deva" | "guru"`
  - `splitRuns(text: string): { script: Script; text: string }[]`
    - Devanagari is U+0900–U+097F plus U+A8E0–U+A8FF.
    - Gurmukhi is U+0A00–U+0A7F.
    - Everything else is latin.
    - Spaces, digits and punctuation join the run before them; at the start of the text they join the run after them.
    - Adjacent runs of the same script merge.
  - `registerFonts(doc: PDFKit.PDFDocument): void`
    - registers `latin`, `latin-b`, `deva`, `deva-b`, `guru` and `guru-b` from `assets/fonts`;
    - resolves paths from `process.cwd()`.
  - `drawText(doc, text: string, x: number, y: number, opts: { size: number; bold?: boolean; color?: string; width?: number; align?: "left" | "right" }): void`
    - draws each run with its own font, one after another, on one line;
    - for `align: "right"`, first measures the total width with `widthOfString` per run.

- [ ] **Step 1: Write failing tests:**
  - `splitRuns("नाम: Ram Kumar")` → `[{deva,"नाम: "},{latin,"Ram Kumar"}]`
  - `splitRuns("IFSC PUNB0123400")` → one latin run
  - `splitRuns("ਕੁੱਲ ₹ 12,000")` → `[{guru,"ਕੁੱਲ ₹ 12,000"}]` (digits and the sign join the run before)
  - **"a PDF with all three scripts embeds the three fonts":** draw `"शुद्ध वेतन ਕੁੱਲ ਤਨਖਾਹ Net pay"` and check the PDF bytes, read as latin1, contain `NotoSansDevanagari`, `NotoSansGurmukhi` and `NotoSans-`.
  - **Shaping, checked with fontkit directly** (`fontkit.openSync(path).layout(text).glyphs`):
    - Devanagari `"कि"`: the first glyph is the i-matra glyph (its `codePoints` include 0x093F).
    - Gurmukhi `"ਕਿ"`: the first glyph's `codePoints` include 0x0A3F.
    - `"क्ष"` lays out as fewer glyphs than its 3 code points (conjunct).
    - `"र्क"` (reph): fewer glyphs than code points.
- [ ] **Step 2: Run** `npx vitest run tests/pdf-text.test.ts`. Expected: FAIL (module and fonts missing).
- [ ] **Step 3: Download the fonts and implement `pdfText.ts`.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
  - **If a shaping test fails:** add `harfbuzzjs` and have `drawText` use it to shape Devanagari and Gurmukhi runs. Draw the shaped glyph ids through pdfkit's font (`doc._font.encode` path, or `doc.text` with the glyph-run API). Ledger the ruling. Rendering through a browser is not allowed.
- [ ] **Step 5: Visual check.**
  - Write a one-page PDF with the slip labels in Hindi and in Punjabi plus the words `क्षमा`, `कर्म`, `ਕਿਰਪਾ` and `ਸਿੰਘ` to the scratchpad.
  - Rasterise it with PyMuPDF (in `scratchpad/pylib`: `python -I` with that path on `sys.path`, `fitz.open(...).load_page(0).get_pixmap(dpi=150).save(...)`).
  - Look at the image. Expected: matras attached, the i-matra before the consonant, conjuncts joined, no boxes.
- [ ] **Step 6: Commit** `feat: bundled Noto fonts and mixed-script PDF text`

---

### Task 3: Language fields, settings, employee form and import column

**Files:**
- Modify:
  - `prisma/schema.prisma` (CRLF): `User.language String?`, `Employee.slipLanguage String?`, `HrEmployee.slipLanguage String?`. Add a new migration created against a scratch copy of the database.
  - `src/lib/settings.ts`: `DEFAULT_SETTINGS["ui.language"] = "en"`, `["slip.language"] = "en"`
  - `src/lib/validation/employee.ts`: `slipLanguage`, optional. Empty or missing gives `null`; otherwise it goes through `toLang`. An unknown value is the error "Slip language must be EN, HI or PA".
  - `src/app/(app)/employees/EmployeeForm.tsx`: a "Slip language" select with "Company default" plus the three names
  - `src/lib/excel/employees.ts`:
    - `EMPLOYEE_COLUMNS` gains `"Slip Language"` after `"Salary From"`;
    - `FIELD["Slip Language"] = "slipLanguage"`;
    - alias `sliplanguage`;
    - the note is in three languages (Task 8 finishes the other notes);
    - export writes `EN`, `HI` or `PA`.
  - `src/lib/hr/generate.ts`:
    - copy `slipLanguage` on create;
    - for already-generated HR employees whose `slipLanguage` is null, set it from the source employee.
  - `src/app/(app)/settings/page.tsx` and its action: two selects, "Screen language (default)" and "Salary slip language (default)"
- Test: `tests/languages-data.test.ts` (2037)

**Interfaces:**
- Consumes: `toLang`, `Lang` (Task 1).
- Produces:
  - `slipLangOf(emp: { slipLanguage: string | null }, settings: Record<string, string>): Lang` in `src/i18n/server.ts`
  - `userLangOf(user: { language?: string | null }, settings: Record<string, string>): Lang` in `src/i18n/server.ts`

- [ ] **Step 1: Write failing tests:**
  - `slipLangOf({slipLanguage:null},{ "slip.language":"pa" }) === "pa"`, `slipLangOf({slipLanguage:"hi"},…) === "hi"`, `slipLangOf({slipLanguage:"xx"},{}) === "en"`
  - `userLangOf({language:null},{ "ui.language":"hi" }) === "hi"`
  - **"import reads Slip Language and leaves it alone when the column is missing":**
    - import `EmpCode, Name, Slip Language` with `HI`, and `slipLanguage` is `"hi"`;
    - re-import `EmpCode, Name` only, and it is still `"hi"`.
  - **"a bad slip language is a row error":** `Slip Language` = `French` gives the error "Slip language must be EN, HI or PA".
  - **"generate copies the slip language and fills empty ones on existing HR employees"** (Review Focus 4):
    - an existing HR copy with null gets the source's `"pa"`;
    - one HR set to `"en"` stays `"en"`.
- [ ] **Step 2: Run** `npx vitest run tests/languages-data.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The migration is `npx prisma migrate dev --name languages` with `DATABASE_URL=file:./scratch-lang.db` on a copy of `test.db`; delete the scratch database afterwards.
- [ ] **Step 4: Run** `npx vitest run tests/languages-data.test.ts tests/employee-import.test.ts tests/hr-generate.test.ts && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: slip language on employees, screen language on users, company defaults`

---

### Task 4: Salary slips in each worker's language

**Files:**
- Modify:
  - `src/lib/reports/slipPdf.ts`: use `registerFonts` and `drawText`, and labels from `t(lang, "slip.*")`
  - `src/app/api/payroll/[runId]/[kind]/route.ts`: the per-slip language, and `?lang=` on single slips
  - `src/app/(app)/payroll/[runId]/page.tsx` (CRLF): next to each "Slip" button, a small menu with "Slip (EN / हिं / ਪੰ)" links
  - `src/lib/payroll/run.ts` (CRLF) and `src/lib/hr/payroll.ts`, only if the payslip queries don't already return `slipLanguage` on the employee
- Test: `tests/slip-pdf.test.ts`

**Interfaces:**
- Consumes: `t`, `monthIn` (Task 1); `registerFonts`, `drawText` (Task 2); `slipLangOf` (Task 3).
- Produces:
  - `buildSlipPdf(company: { name: string; address?: string }, period: { year: number; month: number }, slips: (SheetRow & { lang: Lang })[]): Promise<Buffer>`
  - This replaces the old `month: string` parameter. The route sets each row's `lang`: `toLang(query lang, slipLangOf(employee))`.

- [ ] **Step 1: Write failing tests:**
  - **"a Hindi slip prints Hindi labels":**
    - build one slip with `lang: "hi"`;
    - the PDF contains the Devanagari font;
    - the text extracted from the PDF contains `"शुद्ध वेतन"`. To extract, use pdfkit's ToUnicode map, or check the slip through the same PyMuPDF helper (`page.get_text()`).
  - **"an English slip with a Punjabi name embeds Gurmukhi for the name only"** (Review Focus 1): `lang: "en"`, `name: "ਗੁਰਪ੍ਰੀਤ ਸਿੰਘ"` → the PDF contains the Gurmukhi font and the label "Net pay".
  - **"all slips: each page in its own language":** two rows (`hi`, `pa`) → page 1 has the Hindi label and page 2 the Punjabi one.
  - **"a bad ?lang falls back to the employee's slip language"** (Review Focus 2): the route with `lang=fr` and an employee set to `pa` gives the Punjabi label.
  - **Amounts:** use `₹` if `fontkit.openSync(NotoSans-Regular).hasGlyphForCodePoint(0x20B9)` is true. Then a slip contains `₹`; otherwise it contains `Rs.`.
- [ ] **Step 2: Run** `npx vitest run tests/slip-pdf.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Keep the current layout and colours. If the taller Indian scripts overlap the next line, raise the row spacing.
- [ ] **Step 4: Run** `npx vitest run tests/slip-pdf.test.ts tests/reports.test.ts && npx tsc --noEmit`. Expected: PASS.
  - Then rasterise one Hindi and one Punjabi slip as in Task 2 Step 5 and look at them. Expected: nothing overlaps, no boxes.
- [ ] **Step 5: Commit** `feat: salary slips in each worker's language`

---

### Task 5: Screen language: switch, context, fonts, login

**Files:**
- Create:
  - `src/i18n/server.ts` (if not created in Task 3): `getLang(): Promise<Lang>` for the signed-in user, or the company default when signed out
  - `src/i18n/client.tsx`: `LangProvider`, `useT()`
  - `src/components/LangSwitch.tsx`
  - `src/app/(app)/lang-actions.ts`: `setLanguage(form)`
- Modify:
  - `src/lib/session.ts`: `SessionUser` gains `language?: string | null`; select it
  - `src/app/layout.tsx`:
    - `next/font/local` for Noto Sans Devanagari and Gurmukhi (Regular, Bold) from `assets/fonts`, added after Onest in the font stack;
    - `<html lang={lang}>`
  - `src/app/(app)/layout.tsx`: wrap in `LangProvider`; put `LangSwitch` above the profile card; translate the nav labels and section titles
  - `src/components/Nav.tsx`: the section titles come from props
  - `src/app/login/page.tsx`: company default language
  - `src/app/globals.css`: the font stack
- Test: `tests/lang-switch.test.ts`

**Interfaces:**
- Consumes: `Lang`, `toLang`, `t` (Task 1); `userLangOf` (Task 3).
- Produces:
  - `useT(): { lang: Lang; t: (key: MsgKey, vars?) => string }` for client components
  - `getT(): Promise<{ lang: Lang; t: (key: MsgKey, vars?) => string }>` for server components and server actions
  - `setLanguage(form: FormData): Promise<void>`
    - field `lang`;
    - saves `toLang(lang, "en")` on the signed-in user, writes an audit row, and revalidates the layout.

- [ ] **Step 1: Write failing tests** (call the library function behind the action, `saveUserLanguage(userId, value)`, in `src/i18n/server.ts`):
  - saves `"pa"`;
  - `"xx"` saves `null`, which means the company default.
- [ ] **Step 2: Run** the test. Expected: FAIL.
- [ ] **Step 3: Implement.** The switch is three small buttons, `EN · हिं · ਪੰ`, with the current one marked and `aria-pressed`, in a form posting to `setLanguage`.
- [ ] **Step 4: Run** `npx vitest run tests/lang-switch.test.ts && npx tsc --noEmit`. Expected: PASS.
  - Then run `next dev -p 8082` on a copy of demo.db and switch to हिं and ਪੰ.
  - Expected: the nav is in that language, in the Noto font, and the choice survives a reload.
  - Restore demo.db afterwards.
- [ ] **Step 5: Commit** `feat: per-user screen language with a switch in the side bar`

---

### Task 6: All screens translated

**Files:**
- Modify: every `page.tsx` and client component under `src/app/(app)`, `src/app/login`, `src/app/change-password`, plus `src/components/*.tsx`. Add phrases to the matching `src/i18n/messages/<area>.ts`.
- Test: `tests/no-raw-text.test.ts`

**Interfaces:**
- Consumes: `getT` and `useT` (Task 5).

- [ ] **Step 1: Write the failing test "no screen has untranslated English text":**
  - read every `.tsx` under `src/app` and `src/components`;
  - strip `{…}` expressions, `className`, `href` and other attribute values;
  - find JSX text between `>` and `<` that contains a run of 3 or more ASCII letters;
  - expect none, apart from an allow-list kept in the test: brand words (`lavanya`, `INTERNATIONAL`), abbreviations (PF, ESI, UAN, OT, IFSC, PAN, LWF, eSSL, ECR, EN), and the day codes.
  - Also check the string attributes `placeholder=`, `title=` and `aria-label=` the same way.
- [ ] **Step 2: Run** `npx vitest run tests/no-raw-text.test.ts`. Expected: FAIL, listing the files and the text found.
- [ ] **Step 3: Translate page by page.** Server actions' `ok` and `error` strings that they write themselves go through `getT()`.
  - Library error messages stay English (Global Constraints).
  - Attendance status names in selects and badges use `common.status.*`.
  - The monthly grid (`attendance/monthly/page.tsx`) keeps the codes and gains a legend line above the grid: `P = <Present in lang> · A = … · HD = … · L = … · WO = … · H = … · MP = <Missed punch>`.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: the whole suite is green.
- [ ] **Step 5: Browser check** on a copy of demo.db, in `hi` and in `pa`, taking a screenshot of each page in the nav plus login, import, the payroll run and the employee page.
  - Expected: no English sentences left, apart from typed data and library errors; no text overflowing its button or column.
  - Fix overflows with CSS (`white-space`, widths), not by shortening meaning.
- [ ] **Step 6: Commit** `feat: every screen in English, Hindi and Punjabi` (several commits are fine, one per area)

---

### Task 7: Excel reports and the day-code legend

**Files:**
- Modify:
  - `src/lib/reports/salarySheet.ts`: `buildSalarySheet(meta: { company: string; year: number; month: number; lang: Lang }, rows)`. The title, the sheet name and the column headings go through `t(lang, "reports.*")`; `TOTAL` becomes a translated phrase.
  - `src/app/api/reports/attendance/route.ts`:
    - the title, sheet name and headings (Code, Name, Present, Half, Leave, Absent, Missed, OT hours) in the user's language;
    - day cells unchanged;
    - after the last employee row, one empty row, then one legend row per code: `P` | `<Present in lang>` and so on.
  - `src/app/api/payroll/[runId]/[kind]/route.ts`: pass the user's language to the salary sheet only
- Test: `tests/reports-lang.test.ts`

**Interfaces:**
- Consumes: `t`, `monthIn` (Task 1); `getLang` (Task 5).

- [ ] **Step 1: Write failing tests:**
  - **"salary sheet headings in Punjabi":** the header row contains `t("pa","reports.netPay")`.
  - **"the attendance register keeps day codes and adds a legend":** call the route's builder, extracted as `buildAttendanceRegister(data, lang)` in `src/lib/reports/attendanceRegister.ts`. For `hi`:
    - a day cell reads `P`;
    - a row below the table has `P` and `t("hi","common.status.P")`.
  - **"ECR and ESI are identical whatever the language"** (Review Focus 5): build both for a user with language `hi` and with `en`; the ECR text is equal and the ESI xlsx cell values are equal.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement.** Extracting `buildAttendanceRegister` from the route is part of this step.
- [ ] **Step 4: Run** `npx vitest run tests/reports-lang.test.ts tests/reports.test.ts && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: salary sheet and attendance register in the user's language, with a day-code legend`

---

### Task 8: Template notes in three languages, and "Download wording"

**Files:**
- Modify:
  - `src/lib/excel/employees.ts`: each `NOTES` and `ATT_NOTES` entry becomes the English text, a blank line, the Hindi text, a blank line and the Punjabi text, built from `t(lang, "employees.note.<col>")` for all three languages. Headings are unchanged.
  - `src/app/(app)/settings/page.tsx`: a "Download wording (Excel)" link
- Create: `src/app/api/wording/route.ts`
  - admin only;
  - returns `wording.xlsx` with columns `Key | English | हिन्दी | ਪੰਜਾਬੀ`, one row per `MESSAGES` entry, sorted by key.
- Test: `tests/template-lang.test.ts`

**Interfaces:**
- Consumes: `MESSAGES`, `t` (Task 1).

- [ ] **Step 1: Write failing tests:**
  - **"every template note has all three languages":** each header note of both sheets contains a Devanagari and a Gurmukhi character.
  - **"a template from any language imports cleanly"** (Review Focus 3):
    - fill the template's Employees sheet with one row and its Attendance sheet with one line;
    - run `importWorkbook` as an HR user whose language is `hi`, and as an admin with `en`;
    - expect no header errors and the row imported.
  - **"wording export lists every phrase":** row count = `Object.keys(MESSAGES).length + 1`.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: the whole suite is green.
- [ ] **Step 5: Commit** `feat: template notes in three languages; download the app's wording for review`

---

## After the last task

- Run the full suite and `npx tsc --noEmit`.
- Rasterise one Hindi and one Punjabi slip from a demo-db payroll run and look at them.
- Note for the hand-over: the Hindi and Punjabi wording should be checked by the client (Settings → Download wording).
