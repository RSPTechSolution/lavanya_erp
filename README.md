# Lavanya International — Payroll

Attendance, payroll, salary slips, PF/ESI filings and loans for Lavanya International. It runs on one office PC; everyone else opens it in a browser on the office network.

Two roles:

- **Admin** sees every employee and manages shifts, holidays, eSSL devices, users and settings. Admin and HR each lock and unlock their own payroll months.
- **HR** sees only the employees marked *PF/ESI covered*. HR works on the same records as Admin, so the filings always match the payroll that was actually paid.

## Install (first time)

**On the office PC, use [docs/office-pc-setup.md](docs/office-pc-setup.md).** It covers moving the app and its data across, starting the app automatically at boot, and daily backups. The manual steps below are for a developer machine.

You need Node.js 20 or newer.

```bash
npm install
npx prisma migrate deploy
npm run db:seed
npm run build
npm start
```

The app is then at `http://localhost:3000` on that PC, and at `http://<PC-IP>:3000` from other computers. To find the PC's IP, run `ipconfig` and read the IPv4 address. Allow port 3000 through Windows Firewall when Windows asks.

`.env` holds two settings:

```
DATABASE_URL="file:./dev.db"
SESSION_SECRET="<at least 32 random characters>"
```

Change `SESSION_SECRET` to your own random value before first use; the app refuses to start without one of at least 32 characters. Changing it later signs everyone out.

The app runs over plain http on the office network, so passwords and sessions cross the network unencrypted: keep it on the office LAN only. If you ever put it behind HTTPS, also add `COOKIE_SECURE="true"`.

## First login

Sign in as **admin** with password **admin123**. You must choose a new password straight away. Then:

1. **Settings**: check the company name, address, PF/ESI rates and ceilings, and the weekly off day.
2. **Shifts & holidays**: check the General shift (09:00–17:00) and add this year's holidays.
3. **Users**: create the HR login.
4. **Employees → Import**: download the template, fill in the PF/ESI employees, and upload it. Each employee's *Device user ID* must match the user ID enrolled on the face machine.

## Month-end, in order

1. Without the machine, bring in the month's in and out times with **Attendance → Import attendance**. Fix missed punches under **Attendance → Exceptions**.
2. **Payroll → Run** for the month. Check the draft and add any other deductions.
3. **Finalize**. This recovers loan EMIs and makes FORM-1, the salary sheet and the slips available.
4. **PF / ESI**: pay both by the 15th; the dashboard shows the amounts. The upload files have no button (the company did not want them); the page is still at `/filings`.
5. **Lock** the month (Admin and HR each lock their own payroll). A locked month's attendance and payroll can no longer change.

## Names in Hindi and Punjabi

When the screen, a slip or a sheet is in Hindi or Punjabi, employees' names, fathers' names, departments and designations are shown in that language. Where there is no translation, the English is shown.

- **Names** are spelled from the English automatically when an employee is saved or imported. The guess can be wrong: correct it on the employee page (Personal tab, "Name in Hindi" / "Name in Punjabi"). A name you type is never replaced. **Fill Hindi & Punjabi names** on the Employees page spells every name that is still empty.
- **Excel**: the employee sheet has the columns `Name (Hindi)`, `Name (Punjabi)`, `FatherName (Hindi)`, `FatherName (Punjabi)`. An empty cell, or a file without these columns, keeps what is saved.
- **Departments and designations**: Settings → *Departments and designations in Hindi and Punjabi* lists every one in use, with common words already filled (Production → उत्पादन → ਉਤਪਾਦਨ). Empty a box to show the English.
- Always English: employee codes, bank and ID numbers, addresses, the ECR and ESI files, and names on the eSSL machine. Search uses the English name.

## eSSL face/finger machines

The machines push punches to this app by themselves (ADMS / cloud server mode). No software is needed on the machine side. **Step-by-step setup and test checklist: [docs/device-setup-guide.md](docs/device-setup-guide.md).** If the machine already sends to another PC (such as eTimeTrackLite), follow [docs/essl-with-company-pc.md](docs/essl-with-company-pc.md) instead, so that PC is not disturbed.

1. On the machine: **Menu → Comm. → Cloud Server Setting** (called ADMS on some models).
2. Server address and port = what the **eSSL devices** page shows under "Type this into the machine". HTTPS off, domain name off. Allow the port through Windows Firewall with `scripts\allow-device-port.ps1` (run as administrator).
3. Restart the machine. Within a minute it appears under **eSSL devices**. Tick **Receive punches** for it. Punches it sends before that are kept and applied when you tick it.
4. User IDs the machine sends that no employee has are listed on the devices page with the name from the machine. **Link** them to an employee and their waiting punches go into attendance.
5. From the devices page you can also ask a machine to resend punches since a date, send its user list, or receive every employee's ID and name ready for face/finger enrolment. "What the machines sent" at the bottom shows each request, for troubleshooting.
6. No machine yet? `npm run device:fake -- --server http://localhost:3000` runs a pretend one (type `p 1012` to punch).

The office PC needs a fixed IP (set it in the router or in Windows), or the machines lose it after a restart.

## Backup

On the office PC this is automatic: `scripts/office/install-office.ps1` sets up a backup every day at 2 pm into `backups/`. To take one by hand, even while the app runs, use `node scripts/office/backup.mjs`.

All data is in `prisma/dev.db`. The database runs in WAL mode, so while the app runs its newest changes also sit in `dev.db-wal` beside it. To copy it somewhere safe, such as a USB drive or a cloud folder, use `node scripts/office/backup.mjs`: it makes one complete file even while the app runs. Do that at least once a day and always after finalizing a month.

To restore, stop the app, delete `prisma/dev.db-wal` and `prisma/dev.db-shm` if they are there, put the copy back as `prisma/dev.db`, and start the app again.

## Switching to MySQL (optional)

For more than one office or heavier use:

1. In `prisma/schema.prisma`, change `provider = "sqlite"` to `provider = "mysql"`.
2. Set `DATABASE_URL="mysql://user:password@host:3306/lavanya"` in `.env`.
3. Delete the `prisma/migrations` folder, then run `npx prisma migrate dev --name init` and `npm run db:seed`.
4. Move existing data across with an export/import tool. Employees can also be re-imported from the Excel export.

## Development

```bash
npm run dev     # http://localhost:3000
npm test        # unit tests (uses prisma/test.db)
```

Built with Next.js, Prisma (SQLite), iron-session, ExcelJS and PDFKit.

Rules worth knowing:

- PF is 12% of Basic + DA, capped at ₹15,000.
- ESI is 0.75% of gross wages, and only while gross is ₹21,000 or less.
- Punjab Labour Welfare Fund is ₹5 a month.
- A day with a single punch is a missed punch, and it is unpaid until someone fixes it.
