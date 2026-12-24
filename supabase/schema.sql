-- Mehfooz (Pakistan) Supabase PostgreSQL Schema & Row-Level Security
-- Run in Supabase SQL Editor to enable live auth, persistence, and Realtime sync.

create extension if not exists pgcrypto;

-- 1. User Profiles (real citizen/responder profile & SHA-256 PIN hashes)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  phone text not null,
  responder_name text not null default '',
  cancel_pin_hash text not null,
  duress_pin_hash text not null,
  trusted_contacts jsonb not null default '[]'::jsonb,
  women_safety_mode boolean not null default false,
  device_metadata jsonb not null default '{"model":"","imei1":"","imei2":"","carrier":""}'::jsonb,
  onboarding_completed boolean not null default false,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint profiles_distinct_pins check (cancel_pin_hash <> duress_pin_hash)
);

-- 2. SOS, Duress & Phone Snatching Incidents
create table if not exists public.incidents (
  id text primary key,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reporter_name text not null,
  trigger text not null check (trigger in ('MANUAL_SOS', 'SAFE_WALK_EXPIRED', 'SILENT_DURESS', 'DEVICE_STOLEN')),
  status text not null check (status in ('CREATED', 'ACK_BY_CONTACT', 'DISPATCHED', 'FALSE_ALARM_REVIEW', 'RESOLVED')),
  duress_triggered boolean not null default false,
  duress_triggered_at timestamptz,
  gps_frozen boolean not null default false,
  frozen_at timestamptz,
  device_snapshot jsonb,
  note text not null default '',
  destination_label text,
  share_token text not null unique,
  expires_at timestamptz not null,
  audio_evidence jsonb not null default '[]'::jsonb,
  dispatch_brief jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. GPS Breadcrumb Pings
create table if not exists public.pings (
  id text primary key,
  incident_id text not null references public.incidents (id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  accuracy double precision not null default 0,
  synced_from_offline boolean not null default false,
  source text not null default 'gps',
  timestamp timestamptz not null default now()
);

create index if not exists idx_pings_incident_timestamp on public.pings (incident_id, timestamp);

-- 4. Immutable Audit Logs (INSERT / SELECT only — no UPDATE or DELETE policies)
create table if not exists public.audit_logs (
  id text primary key,
  incident_id text not null references public.incidents (id) on delete cascade,
  from_status text not null,
  to_status text not null,
  actor_uid text not null,
  actor_name text not null,
  note text not null default '',
  timestamp timestamptz not null default now()
);

create index if not exists idx_audit_logs_incident_timestamp on public.audit_logs (incident_id, timestamp);

-- 5. Verified Citizen Hazard Reports (150m / 30min deduplication)
create table if not exists public.hazards (
  id text primary key,
  category text not null check (category in ('ACCIDENT', 'FIRE', 'MEDICAL', 'STREET_HAZARD', 'FLOOD')),
  title text not null,
  description text not null default '',
  lat double precision not null,
  lng double precision not null,
  status text not null check (status in ('UNVERIFIED', 'VERIFIED_CLUSTER', 'RESOLVED')),
  report_count integer not null default 1 check (report_count >= 1),
  verified_by jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_reported_at timestamptz not null default now()
);

-- Enable Row-Level Security on every table
alter table public.profiles enable row level security;
alter table public.incidents enable row level security;
alter table public.pings enable row level security;
alter table public.audit_logs enable row level security;
alter table public.hazards enable row level security;

-- Profiles: users read/write only their own profile
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (auth.uid() = id);
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (auth.uid() = id);
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Incidents: authenticated responders/citizens can view & update open incidents; reporter owns insert
create policy "incidents_select_authenticated" on public.incidents
  for select to authenticated using (true);
create policy "incidents_insert_own" on public.incidents
  for insert to authenticated with check (auth.uid() = reporter_id);
create policy "incidents_update_authenticated" on public.incidents
  for update to authenticated using (true) with check (true);

-- Pings: authenticated read/insert (append-only breadcrumbs)
create policy "pings_select_authenticated" on public.pings
  for select to authenticated using (true);
create policy "pings_insert_authenticated" on public.pings
  for insert to authenticated with check (
    exists (select 1 from public.incidents i where i.id = incident_id)
  );

-- Audit Logs: STRICTLY APPEND-ONLY (SELECT & INSERT only; no UPDATE or DELETE)
create policy "audit_logs_select_authenticated" on public.audit_logs
  for select to authenticated using (true);
create policy "audit_logs_insert_authenticated" on public.audit_logs
  for insert to authenticated with check (
    exists (select 1 from public.incidents i where i.id = incident_id)
  );

-- Hazards: authenticated read/insert/update for deduplicated clustering & resolution
create policy "hazards_select_authenticated" on public.hazards
  for select to authenticated using (true);
create policy "hazards_insert_authenticated" on public.hazards
  for insert to authenticated with check (true);
create policy "hazards_update_authenticated" on public.hazards
  for update to authenticated using (true) with check (true);

-- Enable Realtime broadcasts for live /console and /track sync
alter publication supabase_realtime add table public.incidents;
alter publication supabase_realtime add table public.pings;
alter publication supabase_realtime add table public.audit_logs;
alter publication supabase_realtime add table public.hazards;
