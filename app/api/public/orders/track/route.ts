import { NextResponse } from 'next/server';
import { getStore, ensureStoreLoaded } from '@/lib/server/store';
import { BD_PHONE_REGEX } from '@/lib/types';
import { banglaToEnglishDigits, normalizeBdPhone } from '@/lib/numerals';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  await ensureStoreLoaded();
  const { searchParams } = new URL(req.url);
  const phone = normalizeBdPhone(searchParams.get('phone') || '');
  const query = banglaToEnglishDigits((searchParams.get('query') || '').trim()).toUpperCase();

  if (!BD_PHONE_REGEX.test(phone)) {
    return NextResponse.json(
      { error: 'Enter the 11-digit BD mobile number used when ordering.' },
      { status: 400 }
    );
  }

  const store = getStore();
  let matched = store.orders.filter((o) => o.customerPhone === phone);

  if (query) {
    const normalizedToken = query.startsWith('#') ? query : `#${query}`;
    matched = matched.filter(
      (o) =>
        o.boxToken.toUpperCase() === normalizedToken ||
        o.boxToken.toUpperCase() === query ||
        o.id.toUpperCase() === query
    );
  }

  const nowMs = Date.now();
  const enriched = matched.slice(0, 10).map((order) => {
    const slot = store.slots.find((s) => s.id === order.slotId);
    const placedMs = new Date(order.placedAt).getTime();
    const graceExpiresMs = placedMs + 5 * 60_000;
    const cutoffMs = slot ? new Date(slot.cutoffIso).getTime() : 0;
    const canSelfCancel =
      order.orderStatus === 'pending' && nowMs <= graceExpiresMs && nowMs < cutoffMs;
    const cancelSecondsRemaining = canSelfCancel
      ? Math.max(0, Math.floor((graceExpiresMs - nowMs) / 1000))
      : 0;

    return {
      ...order,
      canSelfCancel,
      cancelSecondsRemaining,
      slotCutoffIso: slot?.cutoffIso || null,
      slotDeliveryWindow: slot?.deliveryWindow || '',
    };
  });

  return NextResponse.json(
    { orders: enriched, serverTimeIso: new Date().toISOString() },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
