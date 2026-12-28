import { NextResponse } from 'next/server';
import { getStore, ensureStoreLoaded } from '@/lib/server/store';
import { BD_PHONE_REGEX, type PhoneRiskResponse } from '@/lib/types';
import { normalizeBdPhone } from '@/lib/numerals';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  await ensureStoreLoaded();
  const { searchParams } = new URL(req.url);
  const phone = normalizeBdPhone(searchParams.get('phone') || '');

  if (!BD_PHONE_REGEX.test(phone)) {
    return NextResponse.json(
      { error: 'Enter a valid 11-digit Bangladeshi mobile number (01XXXXXXXXX).' },
      { status: 400 }
    );
  }

  const store = getStore();
  const profile = store.customers[phone];

  // Find latest completed/delivered order for One-Tap Reorder Last Order
  const lastCompleted = store.orders
    .filter((o) => o.customerPhone === phone && o.orderStatus === 'delivered')
    .sort((a, b) => new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime())[0];

  const lastCompletedOrder = lastCompleted
    ? {
        slotId: lastCompleted.slotId,
        customerName: lastCompleted.customerName,
        zoneCode: lastCompleted.zoneCode,
        messAddress: lastCompleted.messAddress,
        floorRoom: lastCompleted.floorRoom,
        kitchenNote: lastCompleted.kitchenNote,
        deliveryNote: lastCompleted.deliveryNote || '',
        lat: lastCompleted.lat,
        lng: lastCompleted.lng,
        items: lastCompleted.items.map((it) => ({
          menuItemId: it.menuItemId,
          pieces: it.pieces,
          riceModifierId: it.riceModifierId,
          addOnIds: it.addOnIds,
          quantity: it.quantity,
        })),
      }
    : null;

  if (!profile) {
    const res: PhoneRiskResponse = {
      phone,
      riskLevel: 'new',
      blocked: false,
      forceFullAdvance: false,
      deliveredCount: 0,
      ghostedCount: 0,
      message: 'New customer number verified.',
      lastCompletedOrder,
    };
    return NextResponse.json(res);
  }

  const blocked = profile.riskLevel === 'blacklisted';
  const forceFullAdvance = !blocked && (profile.forceAdvance || profile.riskLevel === 'high');

  let message = 'Customer number verified.';
  if (blocked) {
    message = 'Ordering is restricted for this phone number. Please contact the kitchen helpline.';
  } else if (forceFullAdvance) {
    message = 'Full MFS advance payment (100% অ্যাডভান্স পেমেন্ট) is required for this number.';
  } else if (profile.riskLevel === 'trusted') {
    message = `Welcome back — ${profile.deliveredCount} successful deliveries on record.`;
  }

  const res: PhoneRiskResponse = {
    phone,
    riskLevel: profile.riskLevel,
    blocked,
    forceFullAdvance,
    deliveredCount: profile.deliveredCount,
    ghostedCount: profile.ghostedCount,
    message,
    lastCompletedOrder,
  };

  return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
}
