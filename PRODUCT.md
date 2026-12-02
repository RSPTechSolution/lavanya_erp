# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Delegated: Next.js (App Router, TypeScript) + Tailwind + Prisma + SQLite. Chosen because Node is installed and PHP/MySQL are not; Prisma allows a later move to MySQL. See `docs/superpowers/specs/2026-12-02-payroll-erp-design.md`.

## Users

- **Admin** (owner/accounts) of Lavanya International, a Punjab company: manages employees, attendance, payroll runs, loans, settings and users.
- **HR (non-admin)**: manages the PF/ESI-covered employees and their statutory paperwork (ECR, ESI returns, registers).
- Both work at an office desktop or laptop during the working day; phone use is occasional.

## Product Purpose

Run monthly payroll for ~60 PF/ESI-covered employees: attendance from eSSL face machines plus manual entry, salary sheet and slips, PF / ESI / Punjab Labour Welfare Fund deductions, loans and advances, and compliance files. Success: payroll and filings done each month from one trustworthy set of records, quickly.

## Positioning

Built for one company's real payroll routine in Punjab: eSSL punches flow straight into attendance, statutory rules (PF 12% on Basic+DA capped ₹15,000, ESI 0.75%/3.25% on gross ≤ ₹21,000, LWF ₹5) are built in as editable settings, and HR's view is a live filter of the same records.

## Operating Context

Monthly cycle: punches arrive daily → exceptions (missed punches) fixed → month-end payroll run → review salary sheet → finalize → slips printed/shared → PF ECR uploaded to EPFO, ESI file uploaded to ESIC → month locked. Data entry is heavy around month-end; Excel import/export is common.

## Capabilities and Constraints

- Two roles, Admin and HR; one set of records (no separate HR copies). HR sees only PF/ESI-covered employees.
- English only. Desktop-first; must remain usable on a phone.
- No income tax/TDS, no Punjab Development Tax.
- Company name: **Lavanya International**.

## Brand Commitments

- Name: Lavanya International — manufacturer/exporter of garden tools, cultivating tools and contractors' tools. Tagline: "The art of upsurging tools...".
- Logo (seen on the business card; file still to be supplied): an "L" built from a leaf-green leaf and an orange flame-leaf, lowercase "lavanya" wordmark in charcoal with a green spade replacing the dot of the "y", "international" beneath.
- Brand colours (binding, read off the card): sage green ~#5f7d5a, orange ~#e8641e, leaf green ~#7cc242 (to yellow-green), charcoal ~#1f2326, maroon tagline ~#8b1e2b; white card ground. Card signature: diagonal orange and sage bands.
- First theme round (Timetable, Bahi-khata, Terminal Yellow, Warm Surface, standard) rejected by the owner: "not looking good". New samples must use the brand palette.
- Owner wants a premium, hand-crafted look that does not read as a generic AI-made theme; subtle tasteful animation.

## Evidence on Hand

No logo file, employee data, or real payslips yet. Any sample data in mockups is synthetic and must be labelled as such.

## Product Principles

1. Numbers are trusted: every figure traces to real attendance and settings; nothing silently changes after a month is locked.
2. Month-end speed: the common path (fix exceptions → run → finalize → download) takes minutes.
3. Calm density: lots of data on screen, easy to scan, never noisy.
4. Same screens for both roles; scope differs, not the tool.
