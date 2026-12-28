import { NextResponse } from 'next/server';
import {
  checkRateLimitAsync,
  getClientIp,
  isAccountLocked,
  LOCKOUT_DURATION_MS,
  LOCKOUT_MAX_ATTEMPTS,
  signSessionToken,
  verifyOwnerPasswordEnvOverride,
  verifyPassword,
} from '@/lib/server/auth';
import { requireStaffSession } from '@/lib/server/guards';
import { ensureStoreLoaded, getStore, persistStore } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  await ensureStoreLoaded();
  const auth = await requireStaffSession(req);
  if (!auth.ok) return auth.response;
  return NextResponse.json({ user: auth.session }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  await ensureStoreLoaded();
  try {
    const ip = getClientIp(req);
    const rl = await checkRateLimitAsync(`staff-login:${ip}`, 10, 60_000);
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
      return NextResponse.json(
        { error: 'Username and password are required.' },
        { status: 400 }
      );
    }

    const store = getStore();
    const user = store.staffUsers.find(
      (u) => u.active && u.username.toLowerCase() === username
    );

    if (!user) {
      return NextResponse.json(
        { error: 'Invalid staff username or password.' },
        { status: 401 }
      );
    }

    const lock = isAccountLocked(user.lockedUntilIso);
    if (lock.locked) {
      return NextResponse.json(
        {
          error: `Account temporarily locked after repeated failed attempts. Try again in ${lock.retryAfterMinutes} min.`,
        },
        { status: 423 }
      );
    }

    const envOwnerMatch =
      user.role === 'owner' && verifyOwnerPasswordEnvOverride(password);
    const passwordOk = envOwnerMatch || verifyPassword(password, user.passwordHash);

    if (!passwordOk) {
      const nextFails = (user.failedLoginAttempts || 0) + 1;
      user.failedLoginAttempts = nextFails;
      if (nextFails >= LOCKOUT_MAX_ATTEMPTS) {
        user.lockedUntilIso = new Date(Date.now() + LOCKOUT_DURATION_MS).toISOString();
      }
      await persistStore('staff_login_failed');
      return NextResponse.json(
        {
          error:
            nextFails >= LOCKOUT_MAX_ATTEMPTS
              ? 'Too many failed attempts. Account locked for 15 minutes.'
              : 'Invalid staff username or password.',
        },
        { status: nextFails >= LOCKOUT_MAX_ATTEMPTS ? 423 : 401 }
      );
    }

    if ((user.failedLoginAttempts || 0) > 0 || user.lockedUntilIso) {
      user.failedLoginAttempts = 0;
      user.lockedUntilIso = undefined;
      await persistStore('staff_login_ok');
    }

    const sv = typeof user.sessionVersion === 'number' ? user.sessionVersion : 0;
    const token = signSessionToken({
      scope: 'staff',
      userId: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      sv,
    });

    return NextResponse.json(
      {
        token,
        user: {
          userId: user.id,
          username: user.username,
          name: user.name,
          role: user.role,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json({ error: 'Unable to sign in right now.' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  await ensureStoreLoaded();
  const auth = await requireStaffSession(req);
  if (!auth.ok) return auth.response;

  const store = getStore();
  const user = store.staffUsers.find((u) => u.id === auth.session.userId);
  if (user) {
    user.sessionVersion = (typeof user.sessionVersion === 'number' ? user.sessionVersion : 0) + 1;
    await persistStore('staff_logout');
  }
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
