# Kdroid Dashboard — Live-Demo Platform

Control-room dashboard and live audience demo platform for **Kdroid**, an autonomous tomato crop-scouting ground robot (Waveshare UGV Beast + Raspberry Pi 5).

## Features
- **Public Landing Page (`/`)**: Precision-ag white-and-green showcase with live robot chip, real field stats, and a 7-step sticky phone scroll story demonstrating autodrive scouting.
- **Audience Live Queue (`/dashboard/live`)**: Open sign-up with zero-friction queue joining (`new` → `waiting` → `active` → `done`), strict single-active-user turn enforcement, **Check my crop health**, **Deploy Kdroid** autodrive feed, lease-based **Test drive** virtual joystick, and **Emergency stop**.
- **Admin Console (`/dashboard/admin`)**: Live active-turn countdown, +1 min / End turn, Admit / Admit next / Remove / Restore / Delete permanently, live settings (`turn_minutes`, `auto_admit_next`, `allow_deploy`, `allow_test_drive`, `test_drive_max_mps`, `test_drive_max_rad_s`, `open_for_requests`), robot panel, and event log.
- **Scouting Views**: Overview (`/dashboard`), Needs Attention (`/dashboard/needs-attention`), Field Map (`/dashboard/field-map` with grid + Scout Run Timeline), Gallery (`/dashboard/gallery`), and Plant Detail (`/dashboard/plants/:id`).
- **AI Insights & Reports (`/dashboard/insights`)**: Health-mix gauge, disease breakdown, run trends, confidence distribution, cached AI agronomic summaries, per-plant IPM recommendations, CSV export, and printable PDF report.
- **Stage & Preflight (`/dashboard/stage`, `/dashboard/preflight`)**: Projector-readable live stage display and pre-demo health checks.

## Local Development (Windows, macOS & Linux)

Requires **Node.js >= 22.12** and **npm >= 10**.

```bash
npm install
npm run dev
```

For production builds and verification:

```bash
npm run lint
npm run test
npm run build
npm run start
npm run clean
```

## Environment Variables

Copy `.env.example` (or `.env.local.example`) to `.env.local`:

| Variable | Required | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Prod | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Prod | Supabase anon public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Prod (server-only) | Supabase service-role key (never exposed to browser) |
| `ADMIN_EMAILS` | Yes | Comma-separated admin/presenter emails (server-side only) |
| `CROP_NAME` | No | Target crop name (default `tomato`) |
| `AI_PROVIDER` | No | `openai-compatible` or `cyberwave` |
| `LLM_BASE_URL` | Adapter A | OpenAI-compatible API base URL |
| `LLM_API_KEY` | Adapter A (server-only) | LLM API key |
| `LLM_MODEL` | Adapter A | Model name (e.g. `gpt-4o-mini`) |
| `CYBERWAVE_API_KEY` | Adapter B (server-only) | Cyberwave API key (see warning in `generateText.ts`) |
| `CYBERWAVE_MODEL_UUID` | Adapter B | Model UUID (`b46f01c6-be38-4936-806b-cf398329e96c`) |

> When `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are omitted during local development, the server automatically runs in **Local Demo Store mode** with an optional built-in robot simulator so every UI flow can be tested immediately.

## Supabase Setup & Migrations
1. Run `supabase/migrations/20261126000001_demo_platform.sql` in the Supabase SQL Editor.
2. In Supabase Dashboard → **Authentication → Providers → Email**, toggle **"Confirm email" OFF** so audience sign-ups land directly in the app.
3. Ensure Storage bucket `scout-images` exists (public read or signed URLs for captures).
4. Note on open sign-up: Any signed-up user can read scout data (`farms`, `robots`, `scout_records`), while **only the single admitted `active` user (or an admin)** can send commands to the robot.

## Safety Rules
- **One active audience user at a time**: Enforced by PostgreSQL partial unique index `profiles_one_active` and transactional `admit_user()` / `end_turn()` functions.
- **Turn-end safety invariant**: Ending a turn (timer expiry, user exit, admin action, removal, or deletion) always enqueues a `stop` command and zeroes `robot_drive`.
- **Double-guarded manual Test Drive**: The server accepts only normalized intents (`x, z` in `[-1, 1]`), never physical speeds. The robot converts intents using `min(demo_settings, ROBOT_HARD_MAX)` and enforces a `600 ms` monotonic `seq`-based dead-man lease so lost connections always halt the robot.

## Robot Service Contract & Testing
- See [`docs/ROBOT_CONTRACT.md`](docs/ROBOT_CONTRACT.md) for the full Raspberry Pi 5 service specification.
- See [`docs/DEMO_TEST.md`](docs/DEMO_TEST.md) for the stage readiness test script.
- Run `npm run fake-robot -- --confirm` to simulate the robot locally against Supabase.
- Run `npm run seed -- --demo` to seed safe `gv-` demo captures (clean up with `supabase/cleanup_demo_data.sql`).
