# Setting up the payroll app on the office PC

After this, the app starts by itself whenever the office PC is switched on, starts again on its own if it ever stops, and backs up the database every day. Allow about 30 minutes.

## What you need

- The office PC. It needs Windows 10 or 11, internet during setup, and must stay switched on in office hours.
- The zip made on the current computer (step 1), on a USB drive.
- Node.js 20 or newer on the office PC. Download the **LTS** installer from https://nodejs.org and accept every default.

## 1. Make the zip (on the computer that has the app now)

In PowerShell, in the app folder:

```
powershell -ExecutionPolicy Bypass -File scripts\office\make-package.ps1 -Out E:\
```

`E:\` is the USB drive; leave `-Out` off to put the zip on the Desktop. You get `lavanya-payroll-<date>.zip`. It holds:

- the app's code
- the settings file (`.env`)
- a safe copy of the database, taken while the app runs

**The zip holds employee data and the login secret.** Do not email it. Delete it from the USB drive after setup.

## 2. Put it on the office PC

1. Copy the zip to the office PC.
2. Right-click it, choose **Extract All**, and extract to `C:\LavanyaPayroll`.
3. Check that `C:\LavanyaPayroll\package.json` exists. If it is one folder deeper, move the files up.

Use `C:\LavanyaPayroll`, not the Desktop or Downloads. The app runs before anyone logs in to Windows, so it must not live inside one person's user folder.

## 3. Install

1. Click Start, type **PowerShell**, right-click **Windows PowerShell**, and choose **Run as administrator**.
2. Run:

```
cd C:\LavanyaPayroll
powershell -ExecutionPolicy Bypass -File scripts\office\install-office.ps1
```

It takes 5–10 minutes. It:

- installs the app's packages
- backs up and updates the database
- builds the app
- opens port 8081 in Windows Firewall
- creates two Windows tasks:
  - **Lavanya Payroll - app**: runs the app at every start-up
  - **Lavanya Payroll - daily backup**: runs every day at 2 pm

At the end it prints the addresses to use:

```
The payroll app is running and will start by itself every time this PC starts.
  On this PC:        http://localhost:8081
  From other PCs:    http://192.168.1.20:8081
```

## 4. Give the PC a fixed IP

The eSSL machine and the other PCs find the app by the PC's IP address. If the IP changes after a restart, they lose it. Fix it in one of two places:

- **In the router (best):** reserve the PC's IP. Look for "DHCP reservation" or "address binding".
- **In Windows:** Settings → Network → the connection → IP assignment → Manual.

## 5. Check it

1. Open `http://<PC-IP>:8081` from another computer and log in.
2. Restart the office PC. Without logging in to Windows, open the address again from the other computer. It should load within about a minute.
3. Point the eSSL machine at the PC: see [device-setup-guide.md](device-setup-guide.md). Use the IP from step 4 and port 8081.

## Day to day

| Task | How |
|---|---|
| Open the app | `http://<PC-IP>:8081` from any PC on the office network |
| Find backups | `C:\LavanyaPayroll\backups`. One every day at 2 pm, one every time the app starts, kept for 60 days. If the PC is off at 2 pm, the backup runs when it is next switched on. |
| Keep a copy off the PC | Add `BACKUP_COPY_TO="E:\PayrollBackups"` (a USB drive or a Google Drive folder) as a new line in `C:\LavanyaPayroll\.env`. Every backup is then copied there too. |
| Restore a backup | Stop the app (see below). Delete `dev.db-wal` and `dev.db-shm` in `C:\LavanyaPayroll\prisma` if they are there: they belong to the old database and would spoil the restored one. Copy the backup file over `C:\LavanyaPayroll\prisma\dev.db`. Start the app again. |
| The app shows an error, or does not open | Open `C:\LavanyaPayroll\app.log` in Notepad and press **Ctrl+End**: the last lines say what went wrong, each with its date and time. Search for the **Digest** number an error page shows. When the file reaches 5 MB it becomes `app.1.log` and a new `app.log` starts; the 5 newest old files are kept. Start-up steps (backup, database update) are in `logs\server.log`. |
| Stop or start the app | Open Task Scheduler and right-click **Lavanya Payroll - app** → End, or Run. |
| Install an update | Copy the new code over the folder, **keeping** `prisma\dev.db` (with `dev.db-wal` and `dev.db-shm` beside it, if they are there), `.env` and `backups`. Then run `install-office.ps1` again as administrator. |
| Remove the app's tasks | `scripts\office\remove-office.ps1` as administrator. The data and backups stay. |

The app uses plain http, so keep it on the office network only. Don't forward port 8081 from the router to the internet.
