import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  getClientIp,
  signSessionToken,
  verifyPassword,
} from '@/lib/server/auth';
import { requireStaffSession } from '@/lib/server/guards';
import { getStore, ensureStoreLoaded } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  await ensureStoreLoaded();
  const auth = requireStaffSession(req);
  if (!auth.ok) return auth.response;
  return NextResponse.json({ user: auth.session }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  await ensureStoreLoaded();
  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`staff-login:${ip}`, 10, 60_000);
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
      return NextResponse.json(
        { error: 'Username and password are required.' },
        { status: 400 }
      );
    }

    const store = getStore();
    const user = store.staffUsers.find(
      (u) => u.active && u.username.toLowerCase() === username
    );

    if (!user || !verifyPassword(password, user.passwordHash)) {
      return NextResponse.json(
        { error: 'Invalid staff username or password.' },
        { status: 401 }
      );
    }

    const token = signSessionToken({
      scope: 'staff',
      userId: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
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
