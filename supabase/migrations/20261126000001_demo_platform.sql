-- Kdroid Live-Demo Platform Migration (fully idempotent)
-- Safe to run multiple times regardless of prior schema state
-- (compatible with both fresh databases and existing farms(farm_id)/robots(robot_id)/scout_records schemas).

-- 1. Core tables (idempotent creation & column upgrades)
create table if not exists public.farms (
  farm_id text primary key,
  name text not null,
  owner_name text,
  crop_type text default 'tomato',
  rows_count int default 6,
  plants_per_row int default 10,
  created_at timestamptz default now()
);

alter table public.farms add column if not exists crop_type text default 'tomato';
alter table public.farms add column if not exists rows_count int default 6;
alter table public.farms add column if not exists plants_per_row int default 10;

create table if not exists public.robots (
  robot_id text primary key,
  name text not null,
  farm_id text,
  last_seen_at timestamptz,
  status text,
  state text default 'IDLE',
  battery_pct int,
  last_error text,
  created_at timestamptz default now()
);

alter table public.robots add column if not exists state text default 'IDLE';
alter table public.robots add column if not exists battery_pct int;
alter table public.robots add column if not exists last_error text;

create table if not exists public.scout_records (
  id uuid primary key default gen_random_uuid(),
  capture_id text unique not null,
  farm_id text,
  robot_id text,
  crop text default 'tomato',
  crop_type text default 'tomato',
  status text not null check (status in ('healthy', 'diseased', 'caution', 'not_target')),
  disease_guess text,
  ripeness text,
  confidence text,
  notes text,
  note text,
  image_url text,
  row_number int,
  plant_index int,
  scout_run_id text,
  seq int,
  distance_m double precision,
  command_id uuid,
  ai_recommendation jsonb,
  captured_at timestamptz default now()
);

alter table public.scout_records add column if not exists crop_type text;
alter table public.scout_records add column if not exists note text;
alter table public.scout_records add column if not exists scout_run_id text;
alter table public.scout_records add column if not exists seq int;
alter table public.scout_records add column if not exists distance_m double precision;
alter table public.scout_records add column if not exists command_id uuid;
alter table public.scout_records add column if not exists ai_recommendation jsonb;

-- 2. Audience profiles & single-active-turn enforcement
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  status text not null default 'new' check (status in ('new', 'waiting', 'active', 'done', 'removed')),
  queued_at timestamptz,
  turn_started_at timestamptz,
  turn_ends_at timestamptz,
  turn_ended_at timestamptz,
  created_at timestamptz default now()
);

alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists display_name text;
alter table public.profiles add column if not exists status text not null default 'new';
alter table public.profiles add column if not exists queued_at timestamptz;
alter table public.profiles add column if not exists turn_started_at timestamptz;
alter table public.profiles add column if not exists turn_ends_at timestamptz;
alter table public.profiles add column if not exists turn_ended_at timestamptz;
alter table public.profiles add column if not exists created_at timestamptz default now();

create unique index if not exists profiles_one_active
  on public.profiles ((true))
  where status = 'active';

-- 3. Singleton demo_settings table
create table if not exists public.demo_settings (
  id int primary key default 1 check (id = 1),
  turn_minutes int not null default 3,
  auto_admit_next bool not null default false,
  allow_deploy bool not null default false,
  allow_test_drive bool not null default false,
  test_drive_max_mps real not null default 0.2,
  test_drive_max_rad_s real not null default 0.8,
  open_for_requests bool not null default true
);

alter table public.demo_settings add column if not exists turn_minutes int not null default 3;
alter table public.demo_settings add column if not exists auto_admit_next bool not null default false;
alter table public.demo_settings add column if not exists allow_deploy bool not null default false;
alter table public.demo_settings add column if not exists allow_test_drive bool not null default false;
alter table public.demo_settings add column if not exists test_drive_max_mps real not null default 0.2;
alter table public.demo_settings add column if not exists test_drive_max_rad_s real not null default 0.8;
alter table public.demo_settings add column if not exists open_for_requests bool not null default true;

insert into public.demo_settings (id)
values (1)
on conflict (id) do nothing;

-- 4. robot_commands table & exact command CHECK constraint
create table if not exists public.robot_commands (
  id uuid primary key default gen_random_uuid(),
  robot_id text,
  command text not null,
  payload jsonb default '{}'::jsonb,
  user_id uuid references auth.users(id) on delete set null,
  issued_by text,
  status text not null default 'pending' check (status in ('pending', 'acked', 'done', 'failed')),
  stage text,
  result text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.robot_commands add column if not exists payload jsonb default '{}'::jsonb;
alter table public.robot_commands add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.robot_commands add column if not exists issued_by text;
alter table public.robot_commands add column if not exists stage text;
alter table public.robot_commands add column if not exists result text;
alter table public.robot_commands add column if not exists updated_at timestamptz default now();

alter table public.robot_commands drop constraint if exists robot_commands_command_check;
delete from public.robot_commands
where command not in (
  'snap_and_classify',
  'deploy_autodrive',
  'test_drive_start',
  'test_drive_stop',
  'stop',
  'estop',
  'clear_estop'
);
alter table public.robot_commands
  add constraint robot_commands_command_check
  check (command in (
    'snap_and_classify',
    'deploy_autodrive',
    'test_drive_start',
    'test_drive_stop',
    'stop',
    'estop',
    'clear_estop'
  ));

create index if not exists robot_commands_robot_status_idx
  on public.robot_commands (robot_id, status);

create index if not exists robot_commands_user_created_idx
  on public.robot_commands (user_id, created_at desc);

-- 5. robot_events table
create table if not exists public.robot_events (
  id uuid primary key default gen_random_uuid(),
  robot_id text,
  level text not null default 'info' check (level in ('info', 'warn', 'error')),
  message text not null,
  created_at timestamptz default now()
);

-- 6. robot_drive table (manual test-drive lease) & safe default farm/robot seed if empty
create table if not exists public.robot_drive (
  robot_id text primary key,
  x real not null default 0,
  z real not null default 0,
  seq bigint not null default 0,
  lease_ms int not null default 600,
  user_id uuid,
  updated_at timestamptz default now()
);

do $$
declare
  v_has_farm_id boolean;
  v_has_robot_id boolean;
  v_farm_count int;
  v_robot_count int;
  v_default_farm text := 'farm-1';
  v_default_robot text := 'kdroid-1';
begin
  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'farms' and column_name = 'farm_id'
  ) into v_has_farm_id;

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'robots' and column_name = 'robot_id'
  ) into v_has_robot_id;

  select count(*) into v_farm_count from public.farms;
  if v_farm_count = 0 then
    if v_has_farm_id then
      execute 'insert into public.farms (farm_id, name, crop_type, rows_count, plants_per_row) values ($1, $2, $3, 6, 10) on conflict do nothing'
      using 'farm-1', 'Demo Tomato Block A', 'tomato';
    else
      execute 'insert into public.farms (id, name, crop_type, rows_count, plants_per_row) values ($1, $2, $3, 6, 10) on conflict do nothing'
      using 'farm-1', 'Demo Tomato Block A', 'tomato';
    end if;
  else
    if v_has_farm_id then
      execute 'select farm_id from public.farms limit 1' into v_default_farm;
    else
      execute 'select id from public.farms limit 1' into v_default_farm;
    end if;
  end if;

  select count(*) into v_robot_count from public.robots;
  if v_robot_count = 0 then
    if v_has_robot_id then
      execute 'insert into public.robots (robot_id, name, farm_id, state) values ($1, $2, $3, $4) on conflict do nothing'
      using 'kdroid-1', 'Kdroid UGV Beast #1', v_default_farm, 'IDLE';
    else
      execute 'insert into public.robots (id, name, farm_id, state) values ($1, $2, $3, $4) on conflict do nothing'
      using 'kdroid-1', 'Kdroid UGV Beast #1', v_default_farm, 'IDLE';
    end if;
  else
    if v_has_robot_id then
      execute 'select robot_id from public.robots limit 1' into v_default_robot;
    else
      execute 'select id from public.robots limit 1' into v_default_robot;
    end if;
  end if;

  insert into public.robot_drive (robot_id, x, z, seq, lease_ms)
  values (coalesce(v_default_robot, 'kdroid-1'), 0, 0, 0, 600)
  on conflict (robot_id) do nothing;
end
$$;

-- 7. ai_insights table
create table if not exists public.ai_insights (
  id uuid primary key default gen_random_uuid(),
  scope text not null,
  data_hash text unique not null,
  content jsonb not null,
  created_at timestamptz default now()
);

-- 8. Transactional turn management functions (service-role only)
create or replace function public.admit_user(p_user uuid, p_minutes int)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target public.profiles;
  v_now timestamptz := now();
  v_minutes int := greatest(1, least(coalesce(p_minutes, 3), 60));
begin
  select * into v_target
  from public.profiles
  where user_id = p_user
  for update;

  if not found then
    raise exception 'Profile not found for user %', p_user;
  end if;

  if v_target.status = 'removed' then
    raise exception 'Cannot admit a removed user';
  end if;

  update public.profiles
  set status = 'done',
      turn_ended_at = v_now
  where status = 'active'
    and user_id <> p_user;

  update public.profiles
  set status = 'active',
      turn_started_at = v_now,
      turn_ends_at = v_now + make_interval(mins => v_minutes),
      turn_ended_at = null
  where user_id = p_user
  returning * into v_target;

  return v_target;
end;
$$;

create or replace function public.end_turn()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ended uuid;
begin
  update public.profiles
  set status = 'done',
      turn_ended_at = now()
  where status = 'active'
  returning user_id into v_ended;

  return v_ended;
end;
$$;

revoke execute on function public.admit_user(uuid, int) from public, anon, authenticated;
revoke execute on function public.end_turn() from public, anon, authenticated;

-- 9. Row-Level Security (RLS)
alter table public.farms enable row level security;
alter table public.robots enable row level security;
alter table public.scout_records enable row level security;
alter table public.profiles enable row level security;
alter table public.demo_settings enable row level security;
alter table public.robot_commands enable row level security;
alter table public.robot_events enable row level security;
alter table public.robot_drive enable row level security;
alter table public.ai_insights enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "robot_commands_select_own" on public.robot_commands;
create policy "robot_commands_select_own"
  on public.robot_commands
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "farms_select_authenticated" on public.farms;
create policy "farms_select_authenticated"
  on public.farms
  for select
  to authenticated
  using (true);

drop policy if exists "robots_select_authenticated" on public.robots;
create policy "robots_select_authenticated"
  on public.robots
  for select
  to authenticated
  using (true);

drop policy if exists "scout_records_select_authenticated" on public.scout_records;
create policy "scout_records_select_authenticated"
  on public.scout_records
  for select
  to authenticated
  using (true);

-- Note: robot_events, robot_drive, ai_insights, and demo_settings have NO client policies.
-- All reads/writes for those tables go strictly through server routes using the service-role client.

-- 10. Realtime publication (idempotent membership check)
do $$
declare
  v_table text;
begin
  foreach v_table in array array['scout_records', 'robots', 'robot_commands', 'profiles']
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end
$$;
