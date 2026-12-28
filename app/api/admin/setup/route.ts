import { NextResponse } from 'next/server';
import { isValidCoord } from '@/lib/geo';
import { checkRateLimitAsync } from '@/lib/server/auth';
import { encryptSecret, hasStableEncryptionKey, maskKeyHint } from '@/lib/server/crypto';
import { requireStaffSession } from '@/lib/server/guards';
import { getMapsKeySources } from '@/lib/server/maps';
import { checkStoreHealth, ensureStoreLoaded, getStore, persistStore } from '@/lib/server/store';
import { isSupabaseConfigured } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

interface EnvChecklistItem {
  key: string;
  group: 'database' | 'security' | 'maps' | 'optional';
  required: boolean;
  configured: boolean;
  purposeEn: string;
  purposeBn: string;
  noteEn?: string;
}

function isValidApiKeyInput(value: string): boolean {
  if (value.length < 16 || value.length > 220) return false;
  return !/\s/.test(value);
}

function buildEnvChecklist(): EnvChecklistItem[] {
  const hasSupabaseUrl = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim());
  const hasSupabaseAnon = Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim());
  const hasSupabaseService = Boolean(
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_SECRET_KEY?.trim()
  );
  const hasSessionSecret = Boolean(
    process.env.GHOROA_SESSION_SECRET?.trim() &&
      process.env.GHOROA_SESSION_SECRET.trim().length >= 16
  );
  const hasOwnerPass = Boolean(process.env.GHOROA_OWNER_PASSWORD?.trim());
  const hasBrowserMapsEnv = Boolean(
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ||
      process.env.VITE_GOOGLE_MAPS_API_KEY?.trim()
  );
  const hasServerMapsEnv = Boolean(process.env.GOOGLE_MAPS_API_KEY?.trim());
  const hasAppUrl = Boolean(process.env.APP_URL?.trim());
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());

  return [
    {
      key: 'NEXT_PUBLIC_SUPABASE_URL',
      group: 'database',
      required: true,
      configured: hasSupabaseUrl,
      purposeEn: 'Supabase project URL for persistent production orders & menu.',
      purposeBn: 'প্রোডাকশনে অর্ডার ও মেনু সেভ রাখার জন্য Supabase URL।',
    },
    {
      key: 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
      group: 'database',
      required: true,
      configured: hasSupabaseAnon,
      purposeEn: 'Supabase public anon key.',
      purposeBn: 'Supabase পাবলিক anon key।',
    },
    {
      key: 'SUPABASE_SERVICE_ROLE_KEY',
      group: 'database',
      required: true,
      configured: hasSupabaseService,
      purposeEn: 'Server-only key bypassing RLS for API writes & image uploads.',
      purposeBn: 'শুধু সার্ভারের জন্য (RLS bypass) — অর্ডার ও ইমেজ আপলোডের জন্য।',
    },
    {
      key: 'GHOROA_SESSION_SECRET',
      group: 'security',
      required: true,
      configured: hasSessionSecret,
      purposeEn: '64-char hex secret signing Admin/Rider tokens and encrypting saved keys.',
      purposeBn: 'Admin/Rider টোকেন সাইন ও সেভ করা API key এনক্রিপ্ট করার সিক্রেট।',
      noteEn: 'Minimum 16 chars (recommended: 64-char random hex).',
    },
    {
      key: 'GHOROA_OWNER_PASSWORD',
      group: 'security',
      required: false,
      configured: hasOwnerPass,
      purposeEn: 'Optional env override for rotating the primary Owner login password.',
      purposeBn: 'Owner লগইন পাসওয়ার্ড রিসেট বা ওভাররাইড করার অপশনাল ভ্যারিয়েবল।',
    },
    {
      key: 'NEXT_PUBLIC_GOOGLE_MAPS_API_KEY',
      group: 'maps',
      required: false,
      configured: hasBrowserMapsEnv,
      purposeEn: 'Public Maps JavaScript API key (fallback if no Admin override is saved).',
      purposeBn: 'ব্রাউজার ম্যাপের জন্য পাবলিক কী (এডমিন প্যানেলে না থাকলে এটা কাজ করবে)।',
      noteEn: 'Restrict by HTTP referrer (*.vercel.app/* & your custom domain/*).',
    },
    {
      key: 'GOOGLE_MAPS_API_KEY',
      group: 'maps',
      required: false,
      configured: hasServerMapsEnv,
      purposeEn: 'Server-only Google Routes API v2 key for live traffic optimization.',
      purposeBn: 'রাইডার রুট অপ্টিমাইজেশনের জন্য সার্ভার-অনলি Routes API কী।',
      noteEn: 'Fallback only — local shortest-path routing runs even if unset.',
    },
    {
      key: 'APP_URL',
      group: 'optional',
      required: false,
      configured: hasAppUrl,
      purposeEn: 'Canonical hosted application URL.',
      purposeBn: 'ওয়েবসাইটের মূল ডোমেইন URL।',
    },
    {
      key: 'GEMINI_API_KEY',
      group: 'optional',
      required: false,
      configured: hasGemini,
      purposeEn: 'Server-only Gemini key (only needed if AI features are enabled).',
      purposeBn: 'AI ফিচার চালু করলে প্রয়োজনীয় সার্ভার-অনলি কী।',
    },
  ];
}

function resolveRequestHost(req: Request): string {
  const fwdHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = fwdHost || req.headers.get('host')?.trim() || '';
  if (!host) return '';
  const fwdProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const proto = fwdProto || (host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https');
  return `${proto}://${host}`;
}

export async function GET(req: Request) {
  await ensureStoreLoaded();
  const auth = await requireStaffSession(req, ['owner']);
  if (!auth.ok) return auth.response;

  const store = getStore();
  const dbStart = Date.now();
  const storage = await checkStoreHealth();
  const dbLatencyMs = Date.now() - dbStart;

  const maps = getMapsKeySources();
  const originHost = resolveRequestHost(req);
  const referrerHints = Array.from(
    new Set(
      [
        originHost ? `${originHost}/*` : '',
        'https://*.vercel.app/*',
      ].filter(Boolean)
    )
  );

  return NextResponse.json(
    {
      maps: {
        ...maps,
        hasStableEncryptionKey: hasStableEncryptionKey(),
        referrerHints,
      },
      kitchen: {
        baseLat: store.brand.baseLat,
        baseLng: store.brand.baseLng,
        campusName: store.brand.campusName,
      },
      storage: {
        ...storage,
        supabaseConfigured: isSupabaseConfigured(),
        latencyMs: dbLatencyMs,
      },
      envChecklist: buildEnvChecklist(),
      isVercel: Boolean(process.env.VERCEL),
      serverTimeIso: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: Request) {
  await ensureStoreLoaded();
  const auth = await requireStaffSession(req, ['owner']);
  if (!auth.ok) return auth.response;

  const allowed = await checkRateLimitAsync(`admin-setup:${auth.session.userId}`, 20, 60_000);
  if (!allowed) {
    return NextResponse.json(
      { error: 'Too many setup updates. Please wait a minute and try again.' },
      { status: 429 }
    );
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const store = getStore();
    if (!store.integrations) {
      store.integrations = {};
    }

    const changedParts: string[] = [];
    let encryptionWarning = false;

    if (body.clearBrowserKey === true) {
      if (store.integrations.browserMapsApiKey) {
        delete store.integrations.browserMapsApiKey;
        changedParts.push('cleared browser Maps key override');
      }
    } else if (typeof body.browserMapsApiKey === 'string' && body.browserMapsApiKey.trim() !== '') {
      const candidate = body.browserMapsApiKey.trim();
      if (!isValidApiKeyInput(candidate)) {
        return NextResponse.json(
          { error: 'Browser Maps API key must be 16–220 characters with no spaces.' },
          { status: 400 }
        );
      }
      store.integrations.browserMapsApiKey = candidate;
      changedParts.push(`updated browser Maps key (${maskKeyHint(candidate)})`);
    }

    if (body.clearServerKey === true) {
      if (store.integrations.serverRoutesApiKeyEnc || store.integrations.serverRoutesKeyHint) {
        delete store.integrations.serverRoutesApiKeyEnc;
        delete store.integrations.serverRoutesKeyHint;
        changedParts.push('cleared server Routes key override');
      }
    } else if (typeof body.serverRoutesApiKey === 'string' && body.serverRoutesApiKey.trim() !== '') {
      const candidate = body.serverRoutesApiKey.trim();
      if (!isValidApiKeyInput(candidate)) {
        return NextResponse.json(
          { error: 'Server Routes API key must be 16–220 characters with no spaces.' },
          { status: 400 }
        );
      }
      if (!hasStableEncryptionKey()) {
        encryptionWarning = true;
      }
      store.integrations.serverRoutesApiKeyEnc = encryptSecret(candidate);
      store.integrations.serverRoutesKeyHint = maskKeyHint(candidate);
      changedParts.push(`updated server Routes key (${maskKeyHint(candidate)})`);
    }

    if (body.baseLat !== undefined || body.baseLng !== undefined) {
      const nextLat = Number(body.baseLat);
      const nextLng = Number(body.baseLng);
      if (!isValidCoord(nextLat, nextLng)) {
        return NextResponse.json(
          { error: 'Please provide valid kitchen base coordinates.' },
          { status: 400 }
        );
      }
      store.brand.baseLat = Number(nextLat.toFixed(6));
      store.brand.baseLng = Number(nextLng.toFixed(6));
      store.brand.updatedAt = new Date().toISOString();
      changedParts.push(
        `updated kitchen coordinates (${store.brand.baseLat}, ${store.brand.baseLng})`
      );
    }

    if (changedParts.length === 0) {
      return NextResponse.json({
        ok: true,
        message: 'No changes detected.',
        maps: {
          ...getMapsKeySources(),
          hasStableEncryptionKey: hasStableEncryptionKey(),
        },
        kitchen: {
          baseLat: store.brand.baseLat,
          baseLng: store.brand.baseLng,
          campusName: store.brand.campusName,
        },
        encryptionWarning,
      });
    }

    const nowIso = new Date().toISOString();
    store.integrations.updatedAt = nowIso;
    store.integrations.updatedBy = auth.session.name;

    store.auditLogs.unshift({
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorName: auth.session.name,
      actorRole: auth.session.role,
      action: 'update_integrations',
      targetType: 'integrations',
      targetId: 'system_setup',
      details: changedParts.join(', '),
      createdAt: nowIso,
    });
    if (store.auditLogs.length > 300) {
      store.auditLogs.length = 300;
    }

    await persistStore('integrations_updated');

    return NextResponse.json(
      {
        ok: true,
        message: 'Setup updated successfully.',
        maps: {
          ...getMapsKeySources(),
          hasStableEncryptionKey: hasStableEncryptionKey(),
        },
        kitchen: {
          baseLat: store.brand.baseLat,
          baseLng: store.brand.baseLng,
          campusName: store.brand.campusName,
        },
        encryptionWarning,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('Owner setup update failed:', err);
    return NextResponse.json(
      { error: 'Unable to save setup settings right now.' },
      { status: 500 }
    );
  }
}
