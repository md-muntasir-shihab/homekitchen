import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  getClientIp,
  signSessionToken,
  verifyPassword,
} from '@/lib/server/auth';
import { requireRiderSession } from '@/lib/server/guards';
import { getStore, ensureStoreLoaded } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  await ensureStoreLoaded();
  const auth = requireRiderSession(req);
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
    const rl = checkRateLimit(`rider-login:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many login attempts. Please retry in ${rl.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const body = await req.json();
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!username || !password) {
      return NextResponse.json({ error: 'Username and password are required.' }, { status: 400 });
    }

    const store = getStore();
    const rider = store.riders.find(
      (r) => r.active && r.username.toLowerCase() === username
    );

    if (!rider || !verifyPassword(password, rider.passwordHash)) {
      return NextResponse.json({ error: 'Invalid rider username or password.' }, { status: 401 });
    }

    const token = signSessionToken({
      scope: 'rider',
      riderId: rider.id,
      username: rider.username,
      name: rider.name,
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
