import { NextResponse } from 'next/server';
import { getStore, persistStore, pushNotification, ensureStoreLoaded } from '@/lib/server/store';
import { BD_PHONE_REGEX } from '@/lib/types';
import { normalizeBdPhone } from '@/lib/numerals';

export const dynamic = 'force-dynamic';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  await ensureStoreLoaded();
  try {
    const { id } = await context.params;
    const body = await req.json();
    const phone = normalizeBdPhone(String(body.phone || '').trim());

    if (!BD_PHONE_REGEX.test(phone)) {
      return NextResponse.json({ error: 'Valid mobile number required.' }, { status: 400 });
    }

    const store = getStore();
    const order = store.orders.find((o) => o.id === id && o.customerPhone === phone);
    if (!order) {
      return NextResponse.json({ error: 'Order not found for this phone number.' }, { status: 404 });
    }

    if (order.orderStatus !== 'pending') {
      return NextResponse.json(
        { error: 'Cancellation is locked because this order is no longer pending approval.' },
        { status: 409 }
      );
    }

    const slot = store.slots.find((s) => s.id === order.slotId);
    const nowMs = Date.now();
    const placedMs = new Date(order.placedAt).getTime();

    if (nowMs - placedMs > 5 * 60_000) {
      return NextResponse.json(
        { error: 'The 5-minute self-cancellation grace window has expired.' },
        { status: 409 }
      );
    }

    if (slot && nowMs >= new Date(slot.cutoffIso).getTime()) {
      return NextResponse.json(
        { error: 'Cancellation is closed because the meal slot cutoff time has passed.' },
        { status: 409 }
      );
    }

    order.orderStatus = 'cancelled';
    order.cancelledAt = new Date().toISOString();

    // Release booked plates back to the slot
    if (slot) {
      slot.bookedPlates = Math.max(0, slot.bookedPlates - order.totalBoxes);
      if (
        slot.status === 'closed' &&
        !slot.closedByCutoff &&
        new Date(slot.cutoffIso).getTime() > Date.now() &&
        slot.bookedPlates < slot.maxCapacity
      ) {
        slot.status = 'open';
      }
    }

    // Auto-flag Refund Due when a non-fake advance was already paid
    if (order.advancePaid > 0 && order.paymentStatus !== 'flagged_fake') {
      order.refundStatus = 'refund_due';
      order.warningFlags.push(
        `Student self-cancelled with ৳${order.advancePaid} advance — Refund Due`
      );
    }

    if (order.promoCode && Array.isArray(store.promoCodes)) {
      const promoRef = store.promoCodes.find(
        (p) => p.code.toUpperCase() === order.promoCode!.toUpperCase()
      );
      if (promoRef) promoRef.usedCount = Math.max(0, (promoRef.usedCount || 0) - 1);
    }

    pushNotification(store, {
      type: 'student_cancelled',
      title: `Student Self-Cancelled (${order.boxToken})`,
      message: `${order.customerName} cancelled within 5 min.${
        order.advancePaid > 0
          ? ` ৳${order.advancePaid} MFS Refund Due (${order.mfsTrxId || 'N/A'}).`
          : ' No advance paid.'
      }`,
      priority: order.advancePaid > 0 ? 'high' : 'normal',
      targetTab: 'orders',
      targetId: order.id,
    });

    await persistStore('order_cancelled');
    return NextResponse.json({ order });
  } catch (error) {
    console.error('Order cancel failed:', error);
    return NextResponse.json({ error: 'Unable to cancel order.' }, { status: 500 });
  }
}
