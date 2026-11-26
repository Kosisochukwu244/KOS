# Kdroid Robot Service Contract

This document defines the exact database and state contract between the **Kdroid Raspberry Pi 5 robot service** (Waveshare UGV Beast) and the **Kdroid Dashboard** backend (`Supabase`).

> **Scope note:** The robot service runs independently on the Raspberry Pi 5 and is not implemented in this web repository. Both systems communicate strictly through Supabase tables using the service-role key on the robot side.

---

## 1. Heartbeat (`robots` table)

The robot service updates its row in `public.robots` (default `id = 'kdroid-1'`) approximately **every 5 seconds**:

- `last_seen_at`: `now()` (UTC ISO timestamp)
- `state`: one of the exact enum strings below
- `battery_pct`: integer `0..100` (or `null` if unavailable)
- `last_error`: text message (or `null` when nominal)

### Allowed `robots.state` values
- `IDLE`
- `DRIVING`
- `CHECKING`
- `CAPTURING`
- `ANALYSING`
- `TURNING`
- `MANUAL`
- `BLOCKED`
- `STOPPED`
- `ESTOPPED`

### Dashboard liveness derivation
The dashboard **never** trusts a stored `ONLINE`/`OFFLINE` string. It derives liveness from `robots.last_seen_at`:
- `< 20 s` → **LIVE**
- `< 5 min` → **IDLE**
- `>= 5 min` or `null` → **OFFLINE**

---

## 2. Command Queue (`robot_commands` table)

The robot polls `public.robot_commands` where `robot_id = <id>` and `status = 'pending'` ordered by `created_at asc` approximately **every 1 second**.

### Lifecycle
1. On pickup, update `status = 'acked'`, `updated_at = now()`.
2. During execution, optionally update `stage` (`capturing`, `analysing`, `syncing`) and `updated_at = now()`.
3. On completion, update `status = 'done'` (or `'failed'`), `result = <capture_id or message>`, `updated_at = now()`.

### Supported `command` values
| Command | Behaviour |
| --- | --- |
| `snap_and_classify` | Capture one camera frame immediately, run vision-language classification, upload image to `scout-images` storage bucket, insert a row into `scout_records` with `command_id = robot_commands.id`, and mark the command `done` with `result = capture_id`. |
| `deploy_autodrive` | Autonomous scouting loop: drive a short distance (`DRIVING`), stop and check camera for a tomato crop (`CHECKING`). **If a tomato crop is in view (healthy or diseased)**, capture (`CAPTURING`), classify (`ANALYSING`), and insert into `scout_records` with `scout_run_id`, `seq`, and `distance_m`. **If no crop is in view**, turn (`TURNING`) and keep moving. If an obstacle blocks motion, enter `BLOCKED` and wait. Continue until `stop`, `estop`, or failure. |
| `stop` | Finish the current short motion burst safely, halt motors, and transition to `STOPPED` / `IDLE`. |
| `estop` | **Immediate emergency halt.** Zero motor PWM/velocity immediately and latch `state = 'ESTOPPED'`. Reject autonomous or manual motion until `clear_estop` is received. |
| `clear_estop` | Clear the `ESTOPPED` latch and transition to `IDLE`. Only admins may issue this command. |
| `test_drive_start` | Halt any autonomy, enter `state = 'MANUAL'`, and begin polling `public.robot_drive` every **150–200 ms** (only while in `MANUAL` so the database is not polled continuously when idle). |
| `test_drive_stop` | Halt motors immediately, leave `MANUAL` (`state = 'IDLE'`), and stop fast `robot_drive` polling. |

---

## 3. Manual Test-Drive Lease (`robot_drive` table)

While `robots.state = 'MANUAL'`, the robot polls `public.robot_drive` for its `robot_id` every **150–200 ms**:

Columns:
- `x` (`real`, `-1..1`): forward/reverse normalized intent (`+1` forward, `-1` reverse)
- `z` (`real`, `-1..1`): turn normalized intent (`+1` turn left, `-1` turn right)
- `seq` (`bigint`): monotonically increasing sequence number incremented by the dashboard server on each write
- `lease_ms` (`int`, default `600`): maximum duration an intent remains valid after a new `seq` is observed

### Dead-man Lease Rule (Clock-Skew Safe)
1. **Never compare `updated_at` against the Raspberry Pi clock.** Database and robot clocks can drift.
2. When the robot observes `row.seq > last_seen_seq`:
   - Record `last_seen_seq = row.seq`
   - Start/reset a local monotonic timer (`monotonic_now() + lease_ms / 1000.0`).
3. If `x == 0 && z == 0`, or a `stop` / `estop` / `test_drive_stop` command arrives, **halt motors immediately**.
4. Otherwise, convert normalized intents to physical velocities using `demo_settings` (`test_drive_max_mps`, `test_drive_max_rad_s`) clamped against the robot's own hard-coded safety maximums:
   - `v_x = x * min(demo_settings.test_drive_max_mps, ROBOT_HARD_MAX_MPS)`
   - `w_z = z * min(demo_settings.test_drive_max_rad_s, ROBOT_HARD_MAX_RAD_S)`
5. **If the local monotonic timer expires without observing a newer `seq`**, halt motors immediately until a fresh `seq` arrives.

---

## 4. Scout Captures (`scout_records` table)

Every capture uploaded by the robot inserts a row into `public.scout_records`:
- `capture_id`: unique text ID
- `farm_id`, `robot_id`
- `crop_type`: `'tomato'`
- `status`: `'healthy' | 'diseased' | 'caution' | 'not_target'`
- `disease_guess`, `ripeness`, `confidence` (`0..1`), `note`
- `image_url`: public or signed URL in Supabase Storage bucket `scout-images`
- `command_id`: `robot_commands.id` (when triggered by `snap_and_classify`)
- `scout_run_id`, `seq`, `distance_m` (when captured during `deploy_autodrive`)
- `captured_at`: UTC timestamp

---

## 5. Event Log (`robot_events` table)

The robot may insert informational, warning, or error telemetry into `public.robot_events` (`robot_id`, `level` in `info|warn|error`, `message`).
