# Connecting the eSSL machine without disturbing the company PC

The eSSL machine already sends attendance to the company PC. This guide adds the payroll app as a **second** receiver. The company PC keeps working exactly as before.

It takes about 30 minutes. You need the machine's menu password, and someone who can open the eSSL software on the company PC.

## How both can work together

An eSSL machine can hand out punches in two separate ways:

| Way | Who uses it | Machine menu |
|---|---|---|
| **The PC fetches from the machine** over the network (port 4370) | eSSL software on the company PC, usually **eTimeTrackLite** | Comm. → Ethernet (machine's IP) and Comm. Key |
| **The machine sends to a server** by itself (ADMS / Cloud Server) | The payroll app | Comm. → Cloud Server Setting |

The payroll app uses only the second way. If the company PC uses the first way, the two never touch: the machine keeps every punch, the company PC fetches them as before, and the machine also sends a copy to the app.

**Step 1 confirms which way the company PC uses. Do not skip it.**

---

## Step 1: Check how the company PC is connected (5 min, change nothing)

**On the machine:** **Menu → Comm. → Cloud Server Setting** (on some models **ADMS**). Look only; do not save anything.

- **Server address is empty, or the setting is off**: the company PC fetches from the machine. Safe to continue.
- **A server address is already filled in**: the company PC (or an eSSL cloud service) receives through this same setting. Most machines hold only one such address, so changing it would **cut off the company PC**. **Stop here.** Write down the address and port, and ask the eSSL dealer whether the machine model supports a second ADMS server. Bring the answer back before going on.

**On the company PC:** open the eSSL software (eTimeTrackLite or similar) → **Device** list. A device shown with an IP address and port **4370** confirms the PC fetches from the machine.

Also write down (for safety, so they can be checked later):

- **Machine:** Menu → Comm. → Ethernet → IP address, subnet mask, gateway.
- **Machine:** Menu → Comm. → Comm. Key (often 0).
- **Machine:** the number of users. Menu → User Mgt. → All Users, or the machine's info screen.
- **Company PC:** that today's punches download as normal. Do a quick download in the software and note the last punch time.

---

## Step 2: The office PC running the app

1. The app must already be installed and running: see [office-pc-setup.md](office-pc-setup.md). It runs on port **8081**.
2. The office PC and the machine must be on the same office network, and the office PC needs a fixed IP.
3. **If the app is on the same computer as the company's eSSL software**, check that nothing else uses port 8081. Some eSSL server software does. In Command Prompt:

   ```
   netstat -ano | findstr :8081
   ```

   If lines show up **before** the payroll app is installed, another program has the port. Tell the developer, who will move the app to a different port. Don't stop the other program.

4. In the app, sign in as admin → **eSSL devices** → **Machine settings**. The box **"Type this into the machine"** shows the address and port to use.

---

## Step 3: Set the machine to also send to the app (5 min)

On the machine, change **only** this one screen: **Menu → Comm. → Cloud Server Setting** (or **ADMS**).

| Setting | Value |
|---|---|
| Enable domain name | Off |
| Server address | the office PC's IP, from the app's eSSL devices page |
| Server port | 8081 |
| HTTPS | Off |
| Enable proxy server | Off |

Save. If the machine asks to restart, let it.

**Do not change:**
- **Comm. → Ethernet**: IP, DHCP, subnet, gateway. The company PC finds the machine by this IP.
- **Comm. Key**: the company PC needs it.
- **Date and time**: unless it is actually wrong. If it is wrong, it is wrong for the company PC too, so fixing it helps both.
- Users, fingerprints, faces, or any "Clear" / "Delete" option.

---

## Step 4: Turn the machine on in the app (5 min)

1. On **eSSL devices**, the machine appears within a minute with its serial number and **Online**. If not, see "If something goes wrong" below.
2. Give it a name, like *Main gate*. **Don't tick "Receive punches" yet.**
3. Open **Machine settings** and click **Get user list**. This only reads the machine's users; it changes nothing on the machine.
4. After about 10 seconds, click **Link them** at the top. Every user on the machine appears under **"User IDs on the machine that match no employee"**, with the name stored on the machine.
5. For each one, pick the matching employee and click **Link**. Go by the name on the machine. If unsure, check the employee's code in the eSSL software on the company PC. People who are not in the payroll app, such as visitors or ex-staff, can be left unlinked; their punches are ignored.
6. Now tick **Receive punches from this machine** and **Save**.

**Buttons not to use while the company PC shares the machine:**

| Button | Why not |
|---|---|
| **Send employees to machine** | It writes all app employees onto the machine. That adds users and renames existing ones, which the company PC's software also sees. It can also remove a machine admin's admin rights. |
| **Use employee code as device ID for them** | It sets IDs that won't match the machine. Use **Link** instead. |

Enrol new people on the machine the same way as today, through the company's usual process. Then link them in the app.

---

## Step 5: Check both sides (5 min)

| # | Do this | Expected |
|---|---|---|
| 1 | A linked person punches | Within ~10 seconds the punch is on **eSSL devices → Machine settings → Latest punches** in the app, marked **In attendance** |
| 2 | Same person, on the company PC | The eSSL software downloads the same punch as usual |
| 3 | Compare the machine's user count with Step 1 | Same number. The app changed nothing on the machine. |
| 4 | Ping the machine from the company PC (`ping <machine IP>`) | Replies, as before |
| 5 | Next morning | The company PC's attendance download and reports work as normal |

If test 2 fails, the problem is not the app: the app only reads. Check that the machine's Ethernet settings still match what you noted in Step 1.

---

## Taking older punches into the app

Punches from before the machine was linked can be pulled in: on **eSSL devices → Machine settings**, set a date in **Send punches again since** and click **Ask machine**. This only reads.

- If the eSSL software is set to **clear logs from the machine after download**, older punches may no longer be on the machine. The app only gets punches from the time it was connected.
- **November** in the app came from the muster roll PDF and is locked as typed-in days. Machine punches for November won't change it.

---

## If something goes wrong

| Problem | What to do |
|---|---|
| Machine never appears in the app | Check the address and port typed on the machine. HTTPS and domain name must be Off. Run the firewall step on the office PC. Ping the machine from the office PC. |
| Company PC stopped getting punches | Undo the change: on the machine, Cloud Server Setting → set the server address back to what it was in Step 1 (usually empty) or turn it off. Check Ethernet IP and Comm. Key match your notes. The app's settings cannot affect the company PC's connection. |
| Punch goes to the wrong person in the app | The link is wrong. Fix the **Device user ID** on the employee's page in the app. |
| Commands stay **Sent** | The machine model doesn't support that command. Punches still arrive. |

**To disconnect the app completely:** on the machine, clear the Cloud Server address (or set it back to what it was), then on **eSSL devices → Machine settings** use **Remove this machine**. Nothing on the machine or the company PC needs undoing.
