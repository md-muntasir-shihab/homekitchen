import { NextResponse } from 'next/server';
import {
  checkRateLimitAsync,
  getClientIp,
  isAccountLocked,
  LOCKOUT_DURATION_MS,
  LOCKOUT_MAX_ATTEMPTS,
  signSessionToken,
  verifyPassword,
} from '@/lib/server/auth';
import { requireRiderSession } from '@/lib/server/guards';
import { ensureStoreLoaded, getStore, persistStore } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  await ensureStoreLoaded();
  const auth = await requireRiderSession(req);
  if (!auth.ok) return auth.response;
  const store = getStore();
  const rider = store.riders.find((r) => r.id === auth.session.riderId);
  if (!rider) {
    return NextResponse.json({ error: 'Rider account not found.' }, { status: 404 });
  }
  const { passwordHash: _ph, ...safeRider } = rider;
  return NextResponse.json({ rider: safeRider }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  await ensureStoreLoaded();
  try {
    const ip = getClientIp(req);
    const rl = await checkRateLimitAsync(`rider-login:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many login attempts. Please retry in ${rl.retryAfterSec}s.` },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
      );
    }

    const body = await req.json();
    const username = String(body.username || '').trim().toLowerCase().slice(0, 64);
    const password = String(body.password || '');

    if (!username || !password) {
      return NextResponse.json({ error: 'Username and password are required.' }, { status: 400 });
    }

    const store = getStore();
    const rider = store.riders.find(
      (r) => r.active && r.username.toLowerCase() === username
    );

    if (!rider) {
      return NextResponse.json({ error: 'Invalid rider username or password.' }, { status: 401 });
    }

    const lock = isAccountLocked(rider.lockedUntilIso);
    if (lock.locked) {
      return NextResponse.json(
        {
          error: `Account temporarily locked after repeated failed attempts. Try again in ${lock.retryAfterMinutes} min.`,
        },
        { status: 423 }
      );
    }

    if (!verifyPassword(password, rider.passwordHash)) {
      const nextFails = (rider.failedLoginAttempts || 0) + 1;
      rider.failedLoginAttempts = nextFails;
      if (nextFails >= LOCKOUT_MAX_ATTEMPTS) {
        rider.lockedUntilIso = new Date(Date.now() + LOCKOUT_DURATION_MS).toISOString();
      }
      await persistStore('rider_login_failed');
      return NextResponse.json(
        {
          error:
            nextFails >= LOCKOUT_MAX_ATTEMPTS
              ? 'Too many failed attempts. Account locked for 15 minutes.'
              : 'Invalid rider username or password.',
        },
        { status: nextFails >= LOCKOUT_MAX_ATTEMPTS ? 423 : 401 }
      );
    }

    if ((rider.failedLoginAttempts || 0) > 0 || rider.lockedUntilIso) {
      rider.failedLoginAttempts = 0;
      rider.lockedUntilIso = undefined;
      await persistStore('rider_login_ok');
    }

    const sv = typeof rider.sessionVersion === 'number' ? rider.sessionVersion : 0;
    const token = signSessionToken({
      scope: 'rider',
      riderId: rider.id,
      username: rider.username,
      name: rider.name,
      sv,
    });

    const { passwordHash: _ph, ...safeRider } = rider;
    return NextResponse.json(
      { token, rider: safeRider },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json({ error: 'Unable to sign in right now.' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  await ensureStoreLoaded();
  const auth = await requireRiderSession(req);
  if (!auth.ok) return auth.response;

  const store = getStore();
  const rider = store.riders.find((r) => r.id === auth.session.riderId);
  if (rider) {
    rider.sessionVersion = (typeof rider.sessionVersion === 'number' ? rider.sessionVersion : 0) + 1;
    await persistStore('rider_logout');
  }
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
