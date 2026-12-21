# Company sheet formats: design

**Why:** the client files and signs three printed sheets every month. What the app exports must look like them.
The user asked on 2026-12-21 for exports "in the same format as the example sheets".

## What it does
| Sheet | Where | Files |
|---|---|---|
| Monthly Performance | Attendance → month | Excel, PDF (A4 landscape, 4 workers a page) |
| Muster Roll | Attendance → month | Excel, PDF (A4 portrait) |
| FORM-1 wages register | Payroll run, once final | Excel, PDF (A4 landscape, 7 workers a page) |

- Always in English, like the originals. Dates are dd/mm/yyyy; hours are H.MM (7.52 = 7 h 52 min).
- Admin and HR each see their own people, as in the existing reports. A worker who left during the month is included.
- Days before joining, after leaving, or still to come are blank.

## Where values come from
- Status: H prints as HLD and L (the app's one paid leave) as EL. Muster HLD = weekly offs + holidays.
- Shift is the worker's current shift, first three letters (General = GEN), OFF on a weekly off. The app keeps no shift history.
- Early departure = shift end minus time out.
- FORM-1 amounts are the finalized payslip's. TW Rate is the full monthly rate and "Basic &" is basic + DA.
- FPF = employer's pension share, EPF = employer's PF share. Loans and advances print under Advance, other deductions under PDT.
- L. Bal is the loan balance as it stood after that month.
- Blank, because the app does not hold them: skill, arrears, C.A, S.A, sick and casual leave.

## Approaches
1. **One cell grid per sheet, drawn by an Excel writer and a PDF writer (chosen).** The two files cannot drift apart.
2. Separate Excel and PDF code per sheet: six layouts to keep in step.
3. Excel only: no print-ready file.

## Not in this change
Pay rules (PF ceiling, LWF, offs paid to a worker absent all month) and separate casual / earned / sick leave. These need the client's decision.
