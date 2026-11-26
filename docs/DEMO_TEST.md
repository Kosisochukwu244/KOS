# Kdroid Live-Demo End-to-End Test Playbook

Run through this checklist before going on stage.

## Prerequisites
1. Configure `.env.local` (or use the built-in local demo mode for offline dry runs).
2. Start the dashboard server: `npm run dev`
3. Start the fake robot simulator in a second terminal:
   ```bash
   npm run fake-robot -- --confirm
   ```
   Verify `/dashboard/admin` and `/dashboard/live` show the robot badge as **LIVE**.

---

## Test Sequence

### 1. Audience Sign-Up & Queue
- Open an incognito window as **User A** (`alice@example.com`).
- Go to `/signup`, enter Name, Email, Password, and submit.
- **Expected:** User A lands immediately in `/dashboard` or `/dashboard/live` without email verification.
- On `/dashboard/live`, User A taps **Join the queue**.
- **Expected:** Status updates to `waiting` with **"You're #1 in line"**.

### 2. Admin Admits User A
- In your admin window (signed in with an email listed in `ADMIN_EMAILS`), open `/dashboard/admin`.
- **Expected:** User A appears in the Users table with status `waiting`.
- Click **Admit next** (or **Admit** on User A).
- **Expected:** User A transitions to `active` with a live countdown timer; User A's screen automatically unlocks the active controls.

### 3. Check My Crop Health
- As User A on `/dashboard/live`, tap **Check my crop health**.
- **Expected:**
  - Timeline steps progress: Requested → Robot is capturing → Analysing → Done.
  - Fake robot logs `snap_and_classify` execution and inserts a `fake-` record with `command_id`.
  - User A's screen automatically displays the result card (HUD photo frame, status pill, disease guess, ripeness, confidence, one-line note, and **Get recommended fix** button).

### 4. Autodrive Deploy & Stop
- In `/dashboard/admin`, enable **Allow Deploy** in Settings.
- As User A on `/dashboard/live`, tap **Deploy Kdroid**.
- **Expected:**
  - Robot state updates live (`DRIVING` → `CHECKING` → `TURNING` / `CAPTURING` → `ANALYSING`).
  - New `fake-` captures stream into User A's live feed automatically.
- User A taps **Stop**.
- **Expected:** Robot finishes current burst and returns to `STOPPED` / `IDLE`.

### 4b. Manual Test Drive (Lease-Based Joystick)
- In `/dashboard/admin`, enable **Allow Test drive** in Settings.
- As User A on `/dashboard/live`, tap **Test drive**.
- **Expected:**
  - `test_drive_start` is sent and robot enters `MANUAL`.
  - Full-screen driving pad opens showing `MANUAL`, speed cap (`Max 0.2 m/s`), latency pill (`Good` < 600 ms), turn timer, huge red **STOP**, and **Exit test drive**.
- Push and hold the virtual joystick (or press `W` / `ArrowUp`).
- **Expected:** Fake robot terminal prints active `v_x` and `w_z` values within speed caps (`|v_x| <= 0.2 m/s`, `|w_z| <= 0.8 rad/s`).
- Release the joystick (or close/hide the tab).
- **Expected:** Client sends `{x: 0, z: 0}` immediately; if the connection drops, the fake robot prints **"Lease expired — halting motors"** within `600 ms`.
- Tap **Exit test drive**.
- **Expected:** `test_drive_stop` is sent and robot returns to `IDLE`.

### 5. Turn Handoff to User B
- Sign up **User B** (`bob@example.com`) in a second incognito window and tap **Join the queue**.
- As Admin, click **Admit** on User B.
- **Expected:**
  - User A's turn ends immediately (`done`), a `stop` command is enqueued, and `robot_drive` is zeroed.
  - User A sees the **done** summary screen with **View my results**, **Download my report**, and **Join again**.
  - User B becomes `active`.

### 6. Remove & Block User B
- As Admin, click **Remove** on User B.
- **Expected:** User B's turn ends immediately, `stop` command is sent, `robot_drive` is zeroed, and User B sees **"Your access has been removed"** and is signed out.

### 7. Insights, Report & Per-Plant Fix
- Open `/dashboard/insights`.
- **Expected:** KPI row, health-mix gauge, disease frequency bars, run trend, confidence distribution, AI summary card (if AI key configured, else clear config notice), **Download CSV**, and **Download report (PDF)** / print view work cleanly.
- Open a flagged plant detail page or tap **Get recommended fix** on a result card.
- **Expected:** Shows IPM-based recommendation (no pesticide brand names/dosages) and the agronomist disclaimer.

### 8. Preflight & Stage View
- As Admin, open `/dashboard/preflight` and click **Run again**.
- **Expected:** All checks (DB read, storage, robot heartbeat, `demo_settings`, report, `stop` command round-trip) pass green.
- Open `/dashboard/stage` on the projector screen.
- **Expected:** High-contrast projector view (`>= 28px`) shows "Now playing: <first name>", timer, robot state, latest result card, and queue length.

### Cleanup After Testing
Run in Supabase SQL Editor:
```sql
delete from public.scout_records where capture_id like 'fake-%';
```
