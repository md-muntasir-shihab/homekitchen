-- ============================================================================
-- HomeKitchen (ঘরোয়া) — Supabase production schema
-- Applied to project `homekitchen` (nnzfsjugcesottyogdqi, ap-southeast-1).
--
-- The app keeps its domain state as a single StoreState snapshot. On Vercel
-- the local JSON file (`.ghoroa-data/store.json`) is ephemeral, so the
-- durable copy lives here as JSONB and is only ever accessed server-side
-- with the service_role key (lib/server/supabase.ts). RLS is enabled with
-- NO public policies: anon/authenticated keys cannot read or write it.
-- ============================================================================

create table if not exists public.homekitchen_store (
  id text primary key,
  state jsonb not null,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

alter table public.homekitchen_store enable row level security;

comment on table public.homekitchen_store is
  'HomeKitchen full StoreState snapshot (JSONB). Server-only access via service_role key.';

-- Admin-uploaded menu/hero images (served through /api/uploads/<filename>).
insert into storage.buckets (id, name, public)
values ('uploads', 'uploads', true)
on conflict (id) do nothing;

drop policy if exists "Public read uploads" on storage.objects;
create policy "Public read uploads"
  on storage.objects for select
  using (bucket_id = 'uploads');
