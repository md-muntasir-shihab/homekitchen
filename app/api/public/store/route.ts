import { NextResponse } from 'next/server';
import { getStore, ensureStoreLoaded } from '@/lib/server/store';
import type { PublicStorePayload } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  await ensureStoreLoaded();
  const store = getStore();
  const nowMs = Date.now();
  const activePromos = (store.promoCodes || [])
    .filter((p) => {
      if (!p.active) return false;
      if (p.expiresAt && new Date(p.expiresAt).getTime() < nowMs) return false;
      if (p.usageLimit && p.usageLimit > 0 && p.usedCount >= p.usageLimit) return false;
      return true;
    })
    .map((p) => ({
      code: p.code,
      descriptionEn: p.descriptionEn,
      descriptionBn: p.descriptionBn,
      discountType: p.discountType,
      discountValue: p.discountValue,
      minOrderAmount: p.minOrderAmount,
      maxDiscount: p.maxDiscount,
      firstOrderOnly: p.firstOrderOnly,
    }));

  const payload: PublicStorePayload = {
    brand: store.brand,
    zones: store.zones.filter((z) => z.active),
    slots: store.slots,
    categories: store.categories
      .filter((c) => c.active)
      .sort((a, b) => a.sortOrder - b.sortOrder),
    menuItems: store.menuItems.filter((m) => m.active),
    activePromos,
    serverTimeIso: new Date().toISOString(),
  };

  return NextResponse.json(payload, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
