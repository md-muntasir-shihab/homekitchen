export const SUPABASE_POSTGRES_SCHEMA = `-- ============================================================================
-- GHOROA (ঘরোয়া) — Production Supabase PostgreSQL Schema
-- White-Label Multi-Campus Homemade Meal Pre-Order, Dispatch & Accounting
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. White-Label Brand & Campus Configuration
create table if not exists public.brand_config (
  id text primary key default 'primary',
  brand_name text not null default 'ঘরোয়া',
  brand_name_en text not null default 'Ghoroa',
  tagline text not null default '',
  logo_url text default '',
  accent_color text not null default '#B45309' check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  helpline text not null default '',
  announcement text default '',
  campus_name text not null default 'Khulna University (KU)',
  base_lat double precision not null default 22.8022,
  base_lng double precision not null default 89.5340,
  mfs_accounts jsonb not null default '[]'::jsonb,
  advance_policy jsonb not null default '{"mode":"threshold_fixed","thresholdAmount":300,"fixedAdvance":50,"percentAdvance":25}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. Delivery Zones
create table if not exists public.delivery_zones (
  id text primary key,
  code text not null unique check (char_length(code) between 1 and 4),
  name text not null,
  name_bn text not null,
  delivery_fee integer not null default 20 check (delivery_fee >= 0),
  free_delivery_min_boxes integer not null default 3 check (free_delivery_min_boxes >= 0),
  sample_lat double precision not null,
  sample_lng double precision not null,
  active boolean not null default true
);

-- 3. Meal Slots & Atomic Capacity Counters
create table if not exists public.meal_slots (
  id text primary key,
  title text not null,
  title_bn text not null,
  meal_type text not null check (meal_type in ('breakfast','lunch','snacks','dinner','sehri','feast')),
  status text not null default 'open' check (status in ('open','paused','closed')),
  cutoff_at timestamptz not null,
  delivery_window text not null,
  max_capacity integer not null check (max_capacity > 0),
  booked_plates integer not null default 0 check (booked_plates >= 0 and booked_plates <= max_capacity),
  zone_counters jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 4. Menu Items with Fractional Variants (0.5 / 1 / 1.5 / 2 pcs)
create table if not exists public.menu_items (
  id text primary key,
  slot_ids text[] not null default '{}',
  name_en text not null,
  name_bn text not null,
  description text not null default '',
  category text not null check (category in ('beef','fish','chicken','egg_veg','feast')),
  photo_url text default '',
  packaging_fee integer not null default 10 check (packaging_fee >= 0),
  mandatory_advance boolean not null default false,
  mandatory_advance_amount integer not null default 50,
  variants jsonb not null default '[]'::jsonb,
  rice_modifiers jsonb not null default '[]'::jsonb,
  add_ons jsonb not null default '[]'::jsonb,
  active boolean not null default true
);

-- 5. Customer Risk CRM (Keyed by BD Mobile Number)
create table if not exists public.customers (
  phone text primary key check (phone ~ '^01[3-9][0-9]{8}$'),
  name text not null,
  zone_code text references public.delivery_zones(code),
  mess_address text not null default '',
  floor_room text not null default '',
  risk_level text not null default 'new' check (risk_level in ('new','trusted','medium','high','blacklisted')),
  force_advance boolean not null default false,
  delivered_count integer not null default 0,
  ghosted_count integer not null default 0,
  total_spent integer not null default 0,
  past_pins jsonb not null default '[]'::jsonb,
  admin_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Admin-Managed Riders & Sub-Admin Roles
create table if not exists public.riders (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  username text not null unique,
  password_hash text not null,
  active boolean not null default true,
  commission_per_delivery integer not null default 20,
  shift_bonus integer not null default 0,
  assigned_zone_codes text[] not null default '{}',
  shift_settled_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.staff_users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  username text not null unique,
  role text not null check (role in ('owner','manager','kitchen_staff')),
  password_hash text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 7. Orders with Unique MFS TrxID Guard & Manual Refund Workflow
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  box_token text not null,
  slot_id text not null references public.meal_slots(id),
  customer_name text not null,
  customer_phone text not null references public.customers(phone),
  zone_code text not null references public.delivery_zones(code),
  mess_address text not null,
  floor_room text not null default '',
  kitchen_note text not null default '' check (char_length(kitchen_note) <= 100),
  lat double precision not null,
  lng double precision not null,
  items jsonb not null,
  total_boxes integer not null check (total_boxes > 0),
  subtotal integer not null,
  packaging_fee integer not null default 0,
  delivery_fee integer not null default 0,
  total_amount integer not null,
  advance_required integer not null default 0,
  advance_paid integer not null default 0,
  cod_due integer not null default 0,
  mfs_provider text check (mfs_provider in ('bkash','nagad','rocket')),
  mfs_sender_number text,
  mfs_trx_id text unique,
  payment_status text not null default 'cod_only' check (payment_status in ('cod_only','pending_verify','verified','flagged_fake')),
  order_status text not null default 'pending' check (order_status in ('pending','approved','packed','out_for_delivery','delivered','unreachable','cancelled','rejected')),
  refund_status text not null default 'none' check (refund_status in ('none','refund_due','refunded')),
  refund_trx_id text,
  refunded_at timestamptz,
  assigned_rider_id uuid references public.riders(id),
  cash_collected integer default 0,
  idempotency_key text unique,
  placed_at timestamptz not null default now(),
  approved_at timestamptz,
  packed_at timestamptz,
  delivered_at timestamptz
);

-- 8. Daily Bazaar Expenses, Notifications & Owner Audit Log
create table if not exists public.daily_expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null default current_date,
  category text not null check (category in ('bazaar','packaging','gas','rider','other')),
  title text not null,
  amount integer not null check (amount >= 0),
  notes text default '',
  created_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.admin_notifications (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  title text not null,
  message text not null,
  priority text not null default 'normal' check (priority in ('normal','high','critical')),
  read boolean not null default false,
  target_tab text not null default 'orders',
  target_id text,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_name text not null,
  actor_role text not null,
  action text not null,
  target_type text not null,
  target_id text not null,
  details text not null,
  created_at timestamptz not null default now()
);

-- Enable Supabase Realtime publications for live sync across /, /admin, /rider
alter publication supabase_realtime add table public.meal_slots;
alter publication supabase_realtime add table public.orders;
alter publication supabase_realtime add table public.admin_notifications;

-- Row Level Security: public read only on catalog; strict server/service-role writes
alter table public.brand_config enable row level security;
alter table public.delivery_zones enable row level security;
alter table public.meal_slots enable row level security;
alter table public.menu_items enable row level security;
alter table public.orders enable row level security;
alter table public.customers enable row level security;
alter table public.riders enable row level security;
alter table public.staff_users enable row level security;
alter table public.daily_expenses enable row level security;
alter table public.admin_notifications enable row level security;
alter table public.audit_logs enable row level security;

create policy "Public read brand_config" on public.brand_config for select using (true);
create policy "Public read active zones" on public.delivery_zones for select using (active = true);
create policy "Public read meal_slots" on public.meal_slots for select using (true);
create policy "Public read active menu_items" on public.menu_items for select using (active = true);
`;

export const UPSTASH_REDIS_HELPERS = `// lib/redis-locks.ts — Vercel Edge-Compatible Upstash Redis Helpers
import { Redis } from '@upstash/redis';

export const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

/**
 * 1. Atomic Max-Plate Capacity Reservation (Lua Script)
 * Decrements slot capacity atomically and auto-flags sold-out the instant it hits 0.
 */
const RESERVE_CAPACITY_LUA = \`
  local key = KEYS[1]
  local qty = tonumber(ARGV[1])
  local current = tonumber(redis.call('GET', key) or '-1')
  if current < 0 then return -2 end
  if current < qty then return -1 end
  local remaining = redis.call('DECRBY', key, qty)
  return remaining
\`;

export async function reserveSlotCapacity(slotId: string, boxCount: number) {
  const remaining = await redis.eval<number[], number>(
    RESERVE_CAPACITY_LUA,
    [\`ghoroa:slot:\${slotId}:remaining\`],
    [boxCount]
  );
  if (remaining === -1) {
    return { ok: false, reason: 'CAPACITY_EXCEEDED' as const, remaining: 0 };
  }
  return { ok: true, remaining, soldOutNow: remaining === 0 };
}

/**
 * 2. Duplicate MFS Transaction-ID Lock (NX + 90-day retention)
 * Immediately rejects any bKash/Nagad/Rocket TrxID already used today or previously.
 */
export async function claimMfsTransactionId(trxId: string, orderId: string) {
  const normalized = trxId.trim().toUpperCase();
  const acquired = await redis.set(\`ghoroa:trx:\${normalized}\`, orderId, {
    nx: true,
    ex: 60 * 60 * 24 * 90,
  });
  return acquired === 'OK';
}

/**
 * 3. IP + Phone Sliding-Window Rate Limiter (Anti-Spam / Double-Submit)
 */
export async function enforceOrderRateLimit(ip: string, phone: string) {
  const windowKey = \`ghoroa:rl:\${ip}:\${phone}\`;
  const count = await redis.incr(windowKey);
  if (count === 1) {
    await redis.expire(windowKey, 60); // 60-second window
  }
  return { allowed: count <= 5, remaining: Math.max(0, 5 - count) };
}

/**
 * 4. Zero-Latency Brand, Zone & Slot Config Cache
 */
export async function getCachedCatalog<T>(loader: () => Promise<T>): Promise<T> {
  const cached = await redis.get<T>('ghoroa:public:catalog');
  if (cached) return cached;
  const fresh = await loader();
  await redis.set('ghoroa:public:catalog', fresh, { ex: 30 });
  return fresh;
}
`;

export const VERCEL_ENV_EXAMPLE = `# ============================================================================
# GHOROA (ঘরোয়া) — Vercel Production .env.example
# ============================================================================

# Supabase JSONB Store + Realtime Signal + Storage Bucket
NEXT_PUBLIC_SUPABASE_URL="https://your-project.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="your-supabase-anon-key"
SUPABASE_SERVICE_ROLE_KEY="your-supabase-service-role-key"
SUPABASE_STORAGE_BUCKET="ghoroa-media"

# Google Maps Platform (Maps JS API + Server Routes API v2)
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY="your-referrer-restricted-browser-maps-key"
GOOGLE_MAPS_API_KEY="your-server-only-routes-api-key"

# Server-Side Auth, Session & Cron Security (Never prefix with NEXT_PUBLIC_)
GHOROA_SESSION_SECRET="replace-with-64-char-hex-secret"
GHOROA_OWNER_PASSWORD="replace-with-strong-owner-password"
CRON_SECRET="replace-with-random-cron-secret"
`;
