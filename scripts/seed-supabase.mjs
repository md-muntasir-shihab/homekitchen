#!/usr/bin/env node
/**
 * Seed the Supabase `homekitchen_store` row from the committed local seed
 * (`.ghoroa-data/store.json`) when the production database is still empty.
 *
 * Runs as part of `npm run build` (see package.json). Behaviour:
 * - No Supabase env vars        -> skip (local dev, file-backed store).
 * - Row already exists          -> skip (production data is never reset).
 * - Row missing                 -> upsert the seed snapshot via PostgREST.
 * - Network/API failure locally -> warn and continue (file fallback).
 * - Network/API failure on Vercel (process.env.VERCEL=1) -> exit 1, so a
 *   broken Supabase connection fails the deploy loudly instead of silently
 *   shipping an ephemeral, file-backed production instance.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const serviceKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
  process.env.SUPABASE_SECRET_KEY?.trim();
const onVercel = process.env.VERCEL === '1';

function fail(message) {
  console.error(`[seed-supabase] ${message}`);
  if (onVercel) process.exit(1);
}

if (!url || !serviceKey) {
  console.log('[seed-supabase] Supabase env not configured, skipping seed (local file store).');
  process.exit(0);
}

const seedPath = resolve(process.cwd(), '.ghoroa-data', 'store.json');
if (!existsSync(seedPath)) {
  fail(`seed file not found at ${seedPath}`);
  process.exit(0);
}

let state;
try {
  state = JSON.parse(readFileSync(seedPath, 'utf8'));
} catch (error) {
  fail(`could not parse seed file: ${error.message}`);
  process.exit(0);
}

const headers = {
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  'Content-Type': 'application/json',
};

try {
  const check = await fetch(
    `${url}/rest/v1/homekitchen_store?id=eq.primary&select=id`,
    { headers }
  );
  if (!check.ok) {
    fail(`PostgREST check failed (HTTP ${check.status}): ${await check.text()}`);
    process.exit(0);
  }
  const rows = await check.json();
  if (Array.isArray(rows) && rows.length > 0) {
    console.log('[seed-supabase] homekitchen_store row already exists, keeping production data.');
    process.exit(0);
  }

  const upsert = await fetch(`${url}/rest/v1/homekitchen_store?on_conflict=id`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      id: 'primary',
      state,
      version: state.version ?? 1,
      updated_at: new Date().toISOString(),
    }),
  });
  if (!upsert.ok) {
    fail(`seed upsert failed (HTTP ${upsert.status}): ${await upsert.text()}`);
    process.exit(0);
  }
  console.log(
    `[seed-supabase] seeded homekitchen_store from ${seedPath} ` +
      `(${Array.isArray(state.orders) ? state.orders.length : 0} orders, ` +
      `${Array.isArray(state.menuItems) ? state.menuItems.length : 0} menu items).`
  );
} catch (error) {
  fail(`request to Supabase failed: ${error.message}`);
  process.exit(0);
}
