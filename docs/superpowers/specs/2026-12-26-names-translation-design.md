# Names, departments and designations in Hindi and Punjabi

## Intent

The client wants everything in the worker's language, not only the labels: employee names, fathers'
names, department and designation, on screens, salary slips and the company registers. The app's
labels are already in English, Hindi and Punjabi (2026-12-21 languages work); the data typed for each
employee is still English only.

## Decided with the user (2026-12-26)

- **Names: the app writes them, people can correct them, and an Excel can carry them.** Each employee
  has a Hindi and a Punjabi name and father's name. The app fills an empty one by transliteration
  (SHANKAR PRASAD → शंकर प्रसाद / ਸ਼ੰਕਰ ਪ੍ਰਸਾਦ). A name somebody typed is never overwritten.
  The employee Excel (template, import, export) has the four columns.
- **Where a translation is missing, English is shown.** Missing Punjabi shows English, not Hindi.
- **Settings has a short list** of departments and designations with a Hindi and a Punjabi word each
  (Production → उत्पादन → ਉਤਪਾਦਨ). Common words come filled in; the admin can change them; an empty
  box shows English.

## My calls, stated to the user and not objected to

- Father's name gets Hindi and Punjabi too (it prints on FORM-1 and the slip). The address stays English.
- Registers and sheets (Monthly Performance, FORM-1, salary sheet, attendance register) use the
  language they are downloaded in, as their labels already do. Salary slips use each slip's language.
- Stays English: employee code, bank, IFSC, UAN and other numbers, address, ECR and ESI files
  (government upload formats), names sent to the eSSL machine, and search (by English name or code).

## Approaches considered

1. **Built-in transliteration with a word list, editable (chosen).** Works offline on the company PC,
   sends no worker data anywhere, instant for 70+ workers. Some names come out wrong; people fix them
   on the employee page or by Excel.
2. Google's transliteration service: more accurate, but needs internet, may cost money and sends every
   worker's name to Google. Rejected for privacy and reliability.
3. HR types every name: no mistakes, but slow. Kept as the correction path (Excel columns), not the only path.

## Design

**Data.** `Employee` and `HrEmployee` gain `nameHi`, `namePa`, `fatherNameHi`, `fatherNamePa`
(nullable text). A new `Term` table holds the list: `kind` (`department` | `designation`), `en`,
`hi`, `pa`; one row per kind and English word (matched trimmed and case-insensitively). Hand-written
migration; it runs by itself on the company PC start and install, after the automatic backup.

**Transliteration** (`src/lib/names/transliterate.ts`). English spelling of Indian names → Devanagari,
then Devanagari → Gurmukhi. A word list covers frequent name words (KUMAR, SINGH, PRASAD, RAM…);
other words go through spelling rules (aa/ee/oo, sh/kh/bh…, n before a consonant as anusvara/tippi).
Pure function, no network. Initials and digits are kept as they are.

**Filling.** When an employee is saved, imported or generated for HR, each empty Hindi/Punjabi
name or father's name is filled from the English. A typed value is kept. When the English name
changes and the Hindi/Punjabi one was the app's own guess for the old name, it is refreshed; one a
person typed stays. An admin/HR button "Fill missing Hindi/Punjabi names" fills every empty box once
(for workers added before this change). HR's copies are separate from Admin's, as everything else.

**Showing.** One helper `personIn(lang, person, terms)` returns name, father's name, department and
designation in `lang`, each falling back to English. Outputs call it: slips (per slip language),
salary sheet, FORM-1, Monthly Performance, Muster Roll, attendance register, and the main screens
(employee list and page header, attendance, monthly grid, payroll run, loans, dashboard, exceptions).
Sorting and search stay on the English name.

**Editing.** The employee Personal tab shows the four boxes. The Excel has columns
`Name (Hindi)`, `Name (Punjabi)`, `FatherName (Hindi)`, `FatherName (Punjabi)`; an empty cell keeps
what is stored.

**Settings list.** A "Departments and designations" panel lists every department and designation in
use (and any saved), with Hindi and Punjabi boxes. Rows for words in a built-in dictionary of common
terms come filled in. Saving an empty box means "show English".

## Non-goals

- Translating free text other than these four fields (address, remarks, bank names).
- Hindi or Punjabi digits; digits stay 0–9 as in the languages work.
- Changing what the eSSL machine shows.

## Left to the builder

The exact word list and spelling rules; which screens beyond the list above show the localized name;
layout of the Settings panel within the existing page style.
