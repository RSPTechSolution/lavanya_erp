# Connecting the eSSL face/finger machine — step by step

> **Is the machine already connected to another PC (for example eTimeTrackLite on the company PC)? Use [essl-with-company-pc.md](essl-with-company-pc.md) instead.** This guide changes the machine's network settings and sends users to it, which would disturb that PC.

This guide gets the attendance machine sending punches to the payroll app, then tests that everything works. It takes about 30 minutes.

**You need:**
- The office PC with the payroll app (`D:\lavanya-erp`).
- The eSSL machine, powered on, with its network cable plugged into the **same router or switch** as the PC.
- The machine's admin access (its menu password, if one is set).
- Two or three people to test with.

---

## Part 1 — Start the app on the PC (5 min)

1. Open **PowerShell** and run:

   ```powershell
   cd D:\lavanya-erp
   npm run build
   $env:DATABASE_URL="file:./demo.db"; npm start -- -p 8081
   ```

   Leave this window open. The app is now running on **port 8081**, which is the port eSSL machines usually use.

   > `demo.db` is the practice data, so testing won't touch real records. Part 7 explains how to switch to real data.

2. Allow the machine through the Windows Firewall (once only). Right-click **PowerShell → Run as administrator**, then run:

   ```powershell
   cd D:\lavanya-erp
   powershell -ExecutionPolicy Bypass -File scripts\allow-device-port.ps1
   ```

   It should say **"Done. Port 8081 is open for the eSSL machine."**

3. Open `http://localhost:8081` in the browser and sign in as admin.

4. Go to **eSSL devices** (left menu, under ADMIN). Open **Machine settings** at the bottom. The box **"Type this into the machine"** shows the PC's **server address** (for example `192.168.1.4`) and **port** (`8081`). Write them down.

5. Stop Windows from sleeping while testing: **Settings → System → Power → Screen and sleep → "When plugged in, put my device to sleep after" → Never**.

---

## Part 2 — Set up the machine (10 min)

The menu names below are the usual eSSL ones; your model may word them slightly differently.

1. **Check the machine's network:** **Menu → Comm. → Ethernet**
   - Turn **DHCP** on, *or* set an IP address that starts the same as the PC's. If the PC is `192.168.1.4`, use something like `192.168.1.50`, with **Subnet mask** `255.255.255.0` and **Gateway** `192.168.1.1`.
   - Note the machine's IP address.

2. **Point it at the app:** **Menu → Comm. → Cloud Server Setting** (called **ADMS** on some models).

   | Setting | Value |
   |---|---|
   | Enable domain name | **Off** |
   | Server address | the PC's address from Part 1, e.g. `192.168.1.4` |
   | Server port | `8081` |
   | HTTPS | **Off** |
   | Enable proxy server | **Off** |

3. **Check the date and time:** **Menu → System → Date Time**. Set the correct time and the India time zone (GMT+5:30).

4. **Save and restart the machine.**

**Quick check from the PC (optional):** in PowerShell, run `ping 192.168.1.50` (use the machine's IP). If you see "Reply from…", the PC and the machine can reach each other.

---

## Part 3 — Switch the machine on in the app (2 min)

1. On the **eSSL devices** page, wait up to a minute (the page refreshes by itself every 10 seconds). The machine appears at the top with a green **Online** tag, and under **Machine settings** with its **serial number**.
2. Type a name, e.g. **Main gate**.
3. Tick **Receive punches from this machine** and click **Save**.

> Punches the machine sends before you tick the box are **kept**, not lost. They go into attendance the moment you click Save.

---

## Part 4 — Put people on the machine (10 min)

The **user ID** of each person on the machine must match the **Device user ID** on their employee page in the app. The simplest rule is to use the **employee code** for both.

**If people are not enrolled on the machine yet** (fresh machine):

1. On the eSSL devices page, open **Machine settings** and click **Send employees to machine**. The app adds every employee's ID and name to the machine. Watch **Commands to the machine** change from *Waiting* to *Done* (it takes about 10 seconds for every 10 people).
2. On the machine: **Menu → User Mgt. → All Users** → pick the person → enrol their **Face** and/or **Fingerprint**.

**If people are already enrolled on the machine:**

1. Open **Machine settings** and click **Get user list**. After about 10 seconds, click **Link them** at the top: any machine user whose ID matches nobody in the app appears under **"User IDs on the machine that match no employee"**, with their name from the machine.
2. For each one, choose the right employee from the list and click **Link**. Any punches they already made go into their attendance straight away.

> If any employee has no Device user ID, use the button **Use employee code as device ID for them** in **Machine settings**.

---

## Part 5 — Test it (5 min)

Do these in order and tick each one.

| # | Do this | You should see |
|---|---|---|
| 1 | Person A punches **face** | Within about 10 seconds, on **eSSL devices → Machine settings → Latest punches**: their name, **By: Face**, status **In attendance** |
| 2 | Person B punches **finger** | Same, with **By: Finger** |
| 3 | Open the **Dashboard** | **Today at the gate** shows **Live** and both people: *In · Face* and *In · Finger*. The ring at the top counts them |
| 4 | Open **Attendance** (today's date) | Person A and B have an **In** time and show **Missed punch** (they haven't punched out yet, which is correct) |
| 5 | Person A punches again (this is their "out") | Attendance shows an **Out** time and **Worked** hours; the status becomes **Present** (or Half day if it's been short) |
| 6 | Someone the app doesn't know punches (enrol a test user with ID `9999` on the machine) | The page says one person is not linked. Click **Link them**, choose the employee, and the punch moves into attendance |
| 7 | Pull old punches: in **Machine settings** set a date in **Send punches again since**, then **Ask machine** | Command shows **Done**; older punches appear (anything already received is not counted twice) |
| 8 | Unplug the machine's network cable for 2 minutes, punch, plug back in | The punch made while offline arrives after reconnecting |

All eight working means the device side is done.

---

## Part 6 — If something doesn't work

Look at **"What the machines sent"** on the eSSL devices page, under **Machine settings**. It lists every request from the machine.

| Problem | What to check |
|---|---|
| **Nothing at all** in "What the machines sent" | The machine can't reach the PC. Check: same network (the `ping` test); server address and port typed exactly; HTTPS and domain name **Off**; firewall script was run as administrator; the PowerShell window running the app is still open. |
| Machine appears but punches don't go into attendance | Status says **Waiting: machine off**: tick *Receive punches* and Save. Status says **Waiting: link ID**: link the user ID to the employee (Part 4). |
| Shows **"Machine clock N min fast/slow"** | Fix the time on the machine: **Menu → System → Date Time**. While the machine is connected, it sets its clock from this PC's clock (India time), so keep the PC's date and time right. Each punch is saved at the time the machine gives it. |
| Machine shows **Offline** after a while | The PC went to sleep, or the app window was closed. See Part 1, step 5. |
| Commands stay **Sent** and never reach **Done** | The machine doesn't support that command. Punches still work. Enrol people on the machine by hand instead. |
| Wrong person's attendance | The machine user ID and the Device user ID don't match. Fix the ID on the employee page; future punches will be correct. |

---

## Part 7 — After testing: switch to real data

1. On **eSSL devices**, open **Remove this machine** under the machine's panel. Tick **Also delete the punches it sent** and **I'm sure**, then click **Remove machine**. This clears the test punches from the practice data.
2. Stop the app (press `Ctrl + C` in its PowerShell window) and start it on the real data:

   ```powershell
   cd D:\lavanya-erp
   npm start -- -p 8081
   ```

3. The machine reconnects by itself and shows up as a new machine. Tick **Receive punches** and Save, then use **Send punches again since** to collect anything punched in the meantime.

---

## Practising without the machine

A pretend machine is included. It talks to the app exactly like the real one, so you can rehearse all of the above. With the app running, open a second PowerShell window:

```powershell
cd D:\lavanya-erp
npm run device:fake -- --server http://localhost:8081 --users 1012,1015
```

Then type `p 1012` for a face punch, `f 1015` for a finger punch, or `q` to quit. It shows up on the eSSL devices page as **FAKE0001**. Remove it afterwards as in Part 7, step 1.
