-- ============================================================================
-- GHOROA (ঘরোয়া) — Supabase Production Bootstrap Script (JSONB + Realtime + Storage)
-- Run this once in: Supabase Dashboard → SQL Editor → New Query → Run
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Authoritative Application State (Private — Server Service-Role Only)
create table if not exists public.ghoroa_app_state (
  id text primary key,
  version integer not null default 1 check (version >= 1),
  state jsonb not null,
  updated_at timestamptz not null default now()
);

-- 2. Automatic Pre-Restore Backup Snapshots (Private — Server Service-Role Only)
create table if not exists public.ghoroa_app_backups (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  reason text not null default 'pre_restore',
  version integer not null default 1,
  state jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ghoroa_app_backups_created_at
  on public.ghoroa_app_backups (created_at desc);

-- 3. Minimal Public Realtime Sync Signal (Non-Sensitive Version Counter Only)
create table if not exists public.ghoroa_sync_signal (
  id text primary key,
  version integer not null default 1,
  event_type text not null default 'init',
  updated_at timestamptz not null default now()
);

insert into public.ghoroa_sync_signal (id, version, event_type)
values ('primary', 1, 'init')
on conflict (id) do nothing;

-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================

alter table public.ghoroa_app_state enable row level security;
alter table public.ghoroa_app_backups enable row level security;
alter table public.ghoroa_sync_signal enable row level security;

-- Zero public/anon policies on ghoroa_app_state and ghoroa_app_backups.
-- Only backend API routes using SUPABASE_SERVICE_ROLE_KEY can read/write them.

-- Public read-only policy on ghoroa_sync_signal (contains only version + event_type).
drop policy if exists "Public read sync signal" on public.ghoroa_sync_signal;
create policy "Public read sync signal"
  on public.ghoroa_sync_signal
  for select
  using (true);

-- ============================================================================
-- Enable Supabase Realtime ONLY on the non-sensitive sync signal table
-- ============================================================================

do $$
begin
  alter publication supabase_realtime add table public.ghoroa_sync_signal;
exception
  when duplicate_object then
    null;
end $$;

-- ============================================================================
-- Storage Bucket for Dish, Hero & Brand Photos (Public Read, Server-Only Write)
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ghoroa-media',
  'ghoroa-media',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Public read ghoroa-media" on storage.objects;
create policy "Public read ghoroa-media"
  on storage.objects
  for select
  using (bucket_id = 'ghoroa-media');

-- ============================================================================
-- Distributed Rate Limiting (Private — Server Service-Role Only)
-- ============================================================================

create table if not exists public.ghoroa_rate_limits (
  key text primary key,
  count integer not null default 1 check (count >= 1),
  reset_at timestamptz not null
);

create index if not exists idx_ghoroa_rate_limits_reset_at
  on public.ghoroa_rate_limits (reset_at);

alter table public.ghoroa_rate_limits enable row level security;
-- Zero public/anon policies: strictly accessible via service-role backend routes.

create or replace function public.increment_rate_limit(
  p_key text,
  p_max integer,
  p_window_ms integer
)
returns table(allowed boolean, remaining integer, retry_after_sec integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_new_reset timestamptz := v_now + (greatest(1000, p_window_ms) || ' milliseconds')::interval;
  v_count integer;
  v_reset timestamptz;
begin
  -- Opportunistic cleanup of expired buckets (bounded for speed)
  delete from public.ghoroa_rate_limits
  where key in (
    select key from public.ghoroa_rate_limits
    where reset_at <= v_now
    limit 50
  );

  insert into public.ghoroa_rate_limits (key, count, reset_at)
  values (p_key, 1, v_new_reset)
  on conflict (key) do update
  set
    count = case
      when public.ghoroa_rate_limits.reset_at <= v_now then 1
      else public.ghoroa_rate_limits.count + 1
    end,
    reset_at = case
      when public.ghoroa_rate_limits.reset_at <= v_now then v_new_reset
      else public.ghoroa_rate_limits.reset_at
    end
  returning public.ghoroa_rate_limits.count, public.ghoroa_rate_limits.reset_at
  into v_count, v_reset;

  return query select
    (v_count <= p_max) as allowed,
    greatest(0, p_max - v_count) as remaining,
    greatest(1, ceil(extract(epoch from (v_reset - v_now)))::integer) as retry_after_sec;
end;
$$;

revoke all on function public.increment_rate_limit(text, integer, integer) from public;
grant execute on function public.increment_rate_limit(text, integer, integer) to service_role;
