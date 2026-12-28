# Ghoroa (ঘরোয়া) — Supabase, Vercel & Google Maps Deploy Guide

This app runs in **dual mode automatically**:
- **Local / AI Studio preview** (no Supabase env vars): stores data in `.ghoroa-data/store.json`, uploads photos to `.ghoroa-data/uploads`, and syncs via local SSE.
- **Vercel Production** (`NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` set): stores data in Supabase PostgreSQL JSONB with optimistic version locking, archives pre-restore backup snapshots in Supabase, uploads photos to Supabase Storage (`ghoroa-media`), and syncs live via Supabase Realtime + visibility-aware polling.

---

## 1. Supabase Setup (One-Time, ~2 minutes)

1. Create a free Supabase project (choose **Southeast Asia (Singapore)** for low Bangladesh latency).
2. Open **SQL Editor → New Query**.
3. Paste the full contents of [`supabase/schema.sql`](./supabase/schema.sql) and click **Run**.
   - Creates `ghoroa_app_state` (private JSONB store with version lock)
   - Creates `ghoroa_app_backups` (private pre-restore safety snapshots)
   - Creates `ghoroa_sync_signal` (public read-only version counter for Realtime)
   - Enables RLS + Realtime on `ghoroa_sync_signal` ONLY
   - Creates public Storage bucket `ghoroa-media` (JPG/PNG/WebP, 5 MB max)
4. Go to **Project Settings → API** and copy:
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` secret key → `SUPABASE_SERVICE_ROLE_KEY` (keep strictly server-side!)

---

## 2. Google Maps Platform Setup (~2 minutes)

Enable **both** APIs in Google Cloud Console for your project:
1. **Maps JavaScript API** (for Delivery Pin Picker, Live Rider Map, Admin Fleet Map, Rider Route Map)
2. **Routes API** (for server-side multi-stop rider route optimization)

Recommended key security:
- **Browser Key (`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`)**:
  - Application restriction: **Websites (HTTP referrers)**
  - Add:
    - `https://your-domain.com/*`
    - `https://your-app.vercel.app/*`
    - `https://*.vercel.app/*`
  - API restriction: **Maps JavaScript API**
- **Server Key (`GOOGLE_MAPS_API_KEY`)** *(optional but recommended)*:
  - Never prefixed with `NEXT_PUBLIC_`
  - API restriction: **Routes API**
  - (If omitted, `/api/rider/optimize-route` falls back to `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` or `VITE_GOOGLE_MAPS_API_KEY`.)

---

## 3. Vercel Deploy (~2 minutes)

1. Push this repository to GitHub and import it in **Vercel → Add New Project**.
2. Framework preset: **Next.js** (automatically detected; `vercel.json` targets **Singapore `sin1`** and schedules the daily 6:00 AM BST `/api/cron/reset-slots` cron).
3. Add these **Environment Variables** in Vercel Project Settings:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SUPABASE_STORAGE_BUCKET` = `ghoroa-media`
   - `GHOROA_SESSION_SECRET` = output of `openssl rand -hex 32`
   - `CRON_SECRET` = output of `openssl rand -hex 24`
   - `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`
   - `GOOGLE_MAPS_API_KEY` *(optional dedicated server Routes API key)*
   - `GHOROA_OWNER_PASSWORD` *(optional override)*
4. Click **Deploy**.
5. After deployment, open:
   - `https://<your-app>.vercel.app/api/health` → verify `"ok": true`, `"storage": { "mode": "supabase", "reachable": true }`, and `"maps": { "browserConfigured": true, "serverRoutesConfigured": true }`.
   - `https://<your-app>.vercel.app/admin` → upload your existing `.ghoroa-data/store.json` backup via **Data Backup & Restore** if you want to migrate current preview data to Supabase.

---

## 4. Production Security Checklist

Before going live with real customer orders, double-check these items:

1. **Re-run updated `supabase/schema.sql`** so the private `public.ghoroa_rate_limits` table and `public.increment_rate_limit(...)` RPC (locked to `service_role` only) exist in Supabase for distributed rate limiting.
2. **Set strong secrets in Vercel Environment Variables**:
   - `GHOROA_SESSION_SECRET` (`openssl rand -hex 32`) — required for signed Admin/Rider tokens.
   - `GHOROA_OWNER_PASSWORD` (8+ chars, letters + numbers) — runtime override so production never uses the local demo password.
   - `CRON_SECRET` (`openssl rand -hex 24`) — protects `/api/cron/reset-slots`.
3. **Create strong rider passwords**: Admin → **Daily Accounts & Riders** now enforces 8+ characters with letters and numbers; resetting a password or deactivating a rider immediately revokes their existing session.
4. **Brute-force protection active**: 5 consecutive failed Admin or Rider sign-ins lock that account for 15 minutes; sign-out immediately revokes the active session token on the server.
5. **Customer privacy protection**: `/track` and `/api/public/track` require **mobile number + Box Token (or Order ID)** for full order details, address, live GPS, and rider phone; `/api/public/phone-check` returns only reorder items (no personal address/name).
6. **Security headers & CSP**: `next.config.ts` serves `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security` (production), and a `Content-Security-Policy` scoped to Google Maps (`*.googleapis.com`, `*.gstatic.com`), Supabase (`*.supabase.co`, `wss://*.supabase.co`), and PWA assets.

