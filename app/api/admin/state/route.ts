import { NextResponse } from 'next/server';
import { requireStaffSession, sanitizeStoreForAdmin } from '@/lib/server/guards';
import { getStore, ensureStoreLoaded } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  await ensureStoreLoaded();
  const auth = await requireStaffSession(req);
  if (!auth.ok) return auth.response;

  const store = getStore();
  return NextResponse.json(sanitizeStoreForAdmin(store), {
    headers: { 'Cache-Control': 'no-store' },
  });
}
