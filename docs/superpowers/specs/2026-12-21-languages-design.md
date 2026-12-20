# Hindi, Punjabi and English: design

Client item 1, December 2026.

## Intent

Lavanya's HR staff and workers are more at home in Hindi or Punjabi than in English. The client wants the payroll app,
its Excel files and the salary slips available in **English, Hindi (हिन्दी) and Punjabi (ਪੰਜਾਬੀ)**, with the language
configurable. The salary slip matters most, because a worker has to understand what was paid and what was cut.

Success looks like this:
- an HR person who reads Punjabi can run the month entirely in Punjabi;
- each worker gets a slip in their own language, even when the whole month's slips are printed in one go;
- nothing about the money changes with the language: the same amounts, the same files to the PF and ESI portals.

## Goals

1. **Screens.** Every fixed piece of text on every screen can show in any of the three languages: menu, page titles,
   buttons, labels, table headings, notices, empty states and the status names (Present, Absent, Half day and so on).
2. **Each login picks its own language.** A small switch in the side bar (`EN · हिं · ਪੰ`) changes it at once and the
   choice is remembered on that user. A user who never chose sees the company default (Settings).
3. **Salary slips.** Each employee has a *slip language* (empty = the company's slip default). Printing all slips for a
   month gives each worker's slip in that worker's language. A single slip can also be downloaded in a chosen language.
4. **Excel reports** (salary sheet, attendance register) come out in the language of the person downloading them:
   title, sheet name and column headings.
5. **Import template.** Column headings stay in English (the import reads them by name). Each heading's note carries the
   explanation in English, Hindi and Punjabi. The `EXAMPLE-001` row stays as it is.
6. **One place for all wording.** Every translated phrase lives in one dictionary, with English, Hindi and Punjabi side
   by side, so a phrase is changed in one place. Settings has a "Download wording" button that gives the dictionary as
   an Excel file (three columns), so the client can have it checked.

## Non-goals

- Translating what people typed: employee names, addresses, remarks, department names, shift names. They show as typed.
- Editing the wording inside the app. Changes to the dictionary go through the developer (the Excel download is for review).
- Languages other than these three, and right-to-left scripts.
- Indian-script digits (०१२ / ੦੧੨). All numbers, amounts, dates and codes use 0–9 in every language.

## Anti-goals (would make this a failure even if it works)

- **Any change to a government file.** The PF ECR text file and the ESI upload sheet stay exactly as they are, in English,
  whatever language the user has chosen.
- **Broken import.** A template downloaded in Hindi must still import; an English template must import for a Hindi user.
- **Broken letters on the slip.** Hindi and Punjabi in the PDF must join correctly (matras, half letters, ਿ before the
  consonant). Boxes or detached matras on a slip are a failure, not a cosmetic issue.
- **Needing the internet** on the office PC to show or print Hindi or Punjabi.

## Constraints

- The app runs on one office PC with no guaranteed internet. Fonts must ship inside the app.
- The current PDF font (built-in Helvetica) has no Hindi or Punjabi letters, and no ₹ sign (amounts print as "Rs.").
- The screens' font (Onest) is Latin only.
- The import reads columns by English header name (`src/lib/excel/employees.ts`, `headerIndex`). Sheet names
  "Employees" and "Attendance" are looked up by name too.
- Two registers exist: main employees (`Employee`) and HR employees (`HrEmployee`). Slip language must work in both, and
  "Generate HR employees" copies it across.
- About 20 pages and ~2,700 lines of screen code, with text written directly in the code today.

## Approaches considered

1. **Hand-made dictionary + small helper (chosen).** One TypeScript dictionary keyed by phrase id with `en`, `hi`, `pa`;
   a `t(id, vars?)` helper for server code and a React context for client components; the user's language read from the
   session on the server. No new library. The type checker refuses a phrase missing any language.
   Fits a small fixed set of three languages and an offline single-PC install.
2. **An i18n library (next-intl).** Mature, with plural rules and message formatting, but it wants locale-prefixed
   routes or middleware, adds a dependency to an app the office PC rebuilds offline, and its plural/ICU features buy
   little here. Rejected as more machinery than three languages need.
3. **Separate translated copies of pages.** Rejected: every later change would have to be made three times.

## The design, as decided

### Languages and the dictionary
- Language codes: `en`, `hi`, `pa`. Display names: English, हिन्दी, ਪੰਜਾਬੀ.
- Dictionary in `src/i18n/` (one file per area is fine, e.g. `nav`, `payroll`, `slip`), each entry `{ en, hi, pa }`.
  Placeholders like `{name}` are allowed. A missing language is a type error.
- I (Claude) write the Hindi and Punjabi wording. Payroll words follow what Punjab factory slips use: e.g.
  "कटौती / ਕਟੌਤੀ" for deductions, and PF, ESI, UAN, OT kept as their abbreviations.

### Who sees which language
- `User.language` (nullable). Empty = Settings → `ui.language` (default `en`).
- The switch sits in the side bar above the profile card; changing it saves on the user and reloads the page.
- The login page uses the company default.

### Screens
- All fixed text on all pages goes through the dictionary: navigation, headings, buttons, form labels, table headings,
  notices and success messages from server actions, attendance status names, and month names.
- Fonts: Noto Sans Devanagari and Noto Sans Gurmukhi (SIL Open Font License) are bundled in the repo and loaded with
  `next/font/local`, after Onest in the font stack. Their licence file is committed next to them.
- `<html lang>` follows the user's language.

### Salary slips (do this first)
- `Employee.slipLanguage` and `HrEmployee.slipLanguage` (nullable). Empty = Settings → `slip.language` (default `en`).
- Set on the employee form, and by an optional `Slip Language` column in the employee import (`EN`, `HI`, `PA`, or the
  names English / Hindi / Punjabi; empty keeps the current value on update). Export writes it.
- "Generate HR employees" copies it to new HR employees, and also fills it on existing HR employees whose slip language
  is still empty (it never overwrites a value HR has set). The `Slip Language` import column works for the HR register
  too, since HR uses the same import. (My call: slips may be printed from either register, so both must carry it.)
- The "all slips" PDF renders each page in that employee's slip language. The single-slip download takes a language
  choice (default: the employee's slip language).
- Everything fixed on the slip is translated: "Salary slip", the field labels, earnings and deduction names, "Net pay",
  "Paid days 26 of 31", the month name. Company name and address print as entered in Settings.
- The PDF embeds Noto Sans (Latin), Noto Sans Devanagari and Noto Sans Gurmukhi from the bundled files. A slip in any
  language prints Latin text (codes, IFSC, names typed in English) with the Latin font and Indian scripts with theirs.
- Amounts print with the ₹ sign if the bundled font has it, otherwise "Rs." as today.
- Joining letters: pdfkit draws text through fontkit. If the shaping check shows fontkit joins Hindi or Punjabi wrongly,
  the builder may add **harfbuzzjs** (WebAssembly, works offline) to shape the text and have pdfkit draw the shaped
  glyphs. Rendering slips through a bundled browser is not allowed (too heavy for the office PC). (My call.)

### Excel reports
- No new PDF report is added: the slip stays the only PDF.
- Salary sheet and attendance register: title, sheet name and column headings in the downloader's language.
- Day codes in the attendance register and the monthly attendance grid on screen stay in English in every language
  (P, A, HD, L, WO, H), so cells stay narrow and look the same everywhere. A legend in the user's language explains
  them (e.g. "P = हाज़िर", "P = ਹਾਜ਼ਰ"): above the screen grid, and below the table in the Excel register.
  (Client's decision.)
  Numbers and their formats unchanged.
- ECR and ESI files: unchanged, always English (see Anti-goals).
- Employee export and import template: headings English; notes in all three languages, English first.

### Messages from checks
- Messages that the screens and server actions write themselves are translated.
- Row-level import errors and field validation messages produced deep in the libraries stay in English in this round.
  They are shown in the same table as today. (My call: translating them means threading the language through the
  validation layer; it can follow once the rest is in use.)

### Order of work
1. Fonts + dictionary + slip language on employees + translated slips (with the shaping check).
2. Language switch, user and company settings, and all screens.
3. Excel and PDF reports, template notes, "Download wording".

### Branch
- The work branches from `build/payroll` (the payroll code is not on `main` yet) as `build/languages`. (My call.)

## Left to the builder

- Exact file layout of the dictionary and the helper's API.
- How client components receive the language (context provider in the app layout is expected).
- How the shaping check is done (rendering a Hindi and a Punjabi slip and looking at an image of it is expected, plus a
  test that the PDF embeds the Devanagari and Gurmukhi fonts).
- Which Noto files (static weights Regular and Bold are enough) and where they live in the repo.
- Wording of the phrases, within the payroll vocabulary above.
