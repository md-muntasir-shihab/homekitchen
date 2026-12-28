import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { StoreState } from '@/lib/types';

/**
 * Server-only Supabase access for HomeKitchen (ঘরোয়া).
 *
 * Persistence model
 * -----------------
 * The application historically kept the whole StoreState in a local JSON
 * file (`.ghoroa-data/store.json`). That works on a long-lived local server
 * but not on Vercel, where the filesystem is ephemeral/read-only and every
 * cold start would lose orders. The durable production store is therefore a
 * single-row table in Supabase Postgres:
 *
 *   public.homekitchen_store (id text PK, state jsonb, version int, updated_at)
 *
 * The full StoreState snapshot is stored as JSONB in `state`, which keeps
 * this adapter perfectly in sync with the existing synchronous in-memory
 * store API — no call-site rewrites, no lossy column mapping. Access is
 * strictly server-side with the service_role key (RLS is enabled on the
 * table with no public policies, and the service role bypasses RLS).
 *
 * When the Supabase env vars are absent the app transparently falls back to
 * the local JSON file, so `npm run dev` works with zero configuration.
 *
 * Schema: supabase/migrations/20261228000000_homekitchen_store.sql
 */

export const STORE_TABLE = 'homekitchen_store';
export const STORE_ROW_ID = 'primary';
export const UPLOADS_BUCKET = 'uploads';

let cachedClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      (process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
        process.env.SUPABASE_SECRET_KEY?.trim())
  );
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (cachedClient) return cachedClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!.trim();
  const serviceKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim()
  )!;
  cachedClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedClient;
}

/**
 * Load the persisted StoreState snapshot, or null when no row exists yet.
 * Throws on transport/PostgREST errors so callers can distinguish
 * "database empty" from "database unreachable" (and avoid seeding over a
 * healthy remote snapshot during a transient outage).
 */
export async function fetchStoreFromSupabase(): Promise<StoreState | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from(STORE_TABLE)
    .select('state')
    .eq('id', STORE_ROW_ID)
    .maybeSingle();
  if (error) {
    throw new Error(`fetchStore failed: ${error.message}`);
  }
  const state = data?.state as StoreState | undefined;
  if (!state || typeof state !== 'object' || !state.brand || !Array.isArray(state.slots)) {
    return null;
  }
  return state;
}

/** Upsert the StoreState snapshot. Returns true only when Postgres accepted it. */
export async function upsertStoreToSupabase(state: StoreState): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { error } = await supabase.from(STORE_TABLE).upsert(
    {
      id: STORE_ROW_ID,
      state,
      version: state.version ?? 1,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  if (error) {
    console.error('[supabase] upsertStore failed:', error.message);
    return false;
  }
  return true;
}

/** Upload an admin menu/hero image to the Supabase Storage `uploads` bucket. */
export async function uploadImageToSupabase(
  filename: string,
  buffer: Buffer,
  mimeType: string
): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { error } = await supabase.storage
    .from(UPLOADS_BUCKET)
    .upload(filename, buffer, { contentType: mimeType, upsert: true });
  if (error) {
    console.error('[supabase] image upload failed:', error.message);
    return false;
  }
  return true;
}

/** Download a previously uploaded image from Supabase Storage, or null. */
export async function downloadImageFromSupabase(filename: string): Promise<Buffer | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase.storage.from(UPLOADS_BUCKET).download(filename);
  if (error || !data) {
    if (error) console.error('[supabase] image download failed:', error.message);
    return null;
  }
  return Buffer.from(await data.arrayBuffer());
}
