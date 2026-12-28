import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { ensureStoreLoaded, getDhakaDateStr } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

function isAuthorizedCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get('authorization') || '';

  if (secret) {
    const expected = `Bearer ${secret}`;
    const a = Buffer.from(authHeader);
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  // On Vercel production, fail closed if CRON_SECRET is not configured.
  if (process.env.VERCEL) {
    return false;
  }

  // Allow manual local test in dev when CRON_SECRET is unset
  return true;
}

export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const store = await ensureStoreLoaded();
    return NextResponse.json(
      {
        ok: true,
        dhakaDate: getDhakaDateStr(new Date()),
        version: store.version,
        slots: store.slots.map((s) => ({
          id: s.id,
          status: s.status,
          autoResetDaily: Boolean(s.autoResetDaily),
          lastAutoResetDate: s.lastAutoResetDate || null,
          bookedPlates: s.bookedPlates,
        })),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Cron slot reset check failed:', error);
    return NextResponse.json({ error: 'Slot reset check failed.' }, { status: 500 });
  }
}
