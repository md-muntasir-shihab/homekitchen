import { NextResponse } from 'next/server';
import { getStore, ensureStoreLoaded } from '@/lib/server/store';
import type { PublicStorePayload } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  await ensureStoreLoaded();
  const store = getStore();

  const payload: PublicStorePayload = {
    brand: store.brand,
    zones: store.zones.filter((z) => z.active),
    slots: store.slots,
    categories: store.categories
      .filter((c) => c.active)
      .sort((a, b) => a.sortOrder - b.sortOrder),
    menuItems: store.menuItems.filter((m) => m.active),
    serverTimeIso: new Date().toISOString(),
  };

  return NextResponse.json(payload, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
