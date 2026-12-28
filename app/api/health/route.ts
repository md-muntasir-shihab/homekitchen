import { NextResponse } from 'next/server';
import { getMapsConfigStatus } from '@/lib/server/maps';
import { checkStoreHealth } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

export async function GET() {
  const [storeHealth, maps] = await Promise.all([
    checkStoreHealth(),
    Promise.resolve(getMapsConfigStatus()),
  ]);

  const status = storeHealth.reachable ? 200 : 503;

  return NextResponse.json(
    {
      ok: storeHealth.reachable,
      storage: storeHealth,
      maps,
      ts: new Date().toISOString(),
    },
    { status, headers: { 'Cache-Control': 'no-store' } }
  );
}
