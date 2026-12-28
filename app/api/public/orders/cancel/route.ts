import { NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/server/auth';
import { getStore, persistStore, pushNotification, ensureStoreLoaded } from '@/lib/server/store';
import { normalizeBdPhone } from '@/lib/numerals';
import { BD_PHONE_REGEX } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  await ensureStoreLoaded();
  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`cancel:${ip}`, 15, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many requests. Please wait ${rl.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const body = await req.json();
    const phone = normalizeBdPhone(String(body.phone || ''));
    const orderId = String(body.orderId || '').trim();
    const boxToken = String(body.boxToken || '').trim().toUpperCase().replace(/^#/, '');
    const reason = String(body.reason || 'Customer cancelled before cutoff').trim().slice(0, 140);

    if (!BD_PHONE_REGEX.test(phone)) {
      return NextResponse.json(
        { error: 'Please provide the 11-digit mobile number used for this order.' },
        { status: 400 }
      );
    }

    const store = getStore();
    const order = store.orders.find(
      (o) =>
        o.customerPhone === phone &&
        ((orderId && o.id === orderId) ||
          (boxToken && o.boxToken.toUpperCase().replace(/^#/, '') === boxToken))
    );

    if (!order) {
      return NextResponse.json(
        { error: 'Order not found for this mobile number.' },
        { status: 404 }
      );
    }

    if (order.orderStatus !== 'pending' && order.orderStatus !== 'approved') {
      return NextResponse.json(
        {
          error:
            order.orderStatus === 'cancelled'
              ? 'This order is already cancelled.'
              : 'This order is already being packed or delivered and can no longer be self-cancelled.',
        },
        { status: 400 }
      );
    }

    const slot = store.slots.find((s) => s.id === order.slotId);
    const cutoffMs = slot ? Date.parse(slot.cutoffIso) : NaN;
    if (slot && Number.isFinite(cutoffMs) && cutoffMs <= Date.now()) {
      return NextResponse.json(
        {
          error:
            'The order cutoff time has passed. Please call the kitchen helpline if you need assistance.',
        },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    order.orderStatus = 'cancelled';
    order.cancelledAt = nowIso;
    order.returnReason = reason;
    order.returnNote = 'Self-cancelled by customer before meal slot cutoff.';

    if (slot) {
      slot.bookedPlates = Math.max(0, slot.bookedPlates - order.totalBoxes);
      if (
        slot.status === 'closed' &&
        !slot.closedByCutoff &&
        Number.isFinite(cutoffMs) &&
        cutoffMs > Date.now() &&
        slot.bookedPlates < slot.maxCapacity
      ) {
        slot.status = 'open';
      }
    }

    if (
      order.advancePaid > 0 &&
      order.paymentStatus !== 'flagged_fake' &&
      order.refundStatus === 'none'
    ) {
      order.refundStatus = 'refund_due';
    }

    if (order.promoCode && Array.isArray(store.promoCodes)) {
      const promoRef = store.promoCodes.find(
        (p) => p.code.toUpperCase() === order.promoCode!.toUpperCase()
      );
      if (promoRef) promoRef.usedCount = Math.max(0, (promoRef.usedCount || 0) - 1);
    }

    pushNotification(store, {
      type: 'student_cancelled',
      title: `Self-Cancelled: ${order.boxToken}`,
      message: `${order.customerName} (${order.customerPhone}) cancelled before cutoff. Reason: ${reason}${
        order.advancePaid > 0 ? ` · Refund due: ৳${order.advancePaid}` : ''
      }`,
      priority: order.advancePaid > 0 ? 'high' : 'normal',
      targetTab: 'orders',
      targetId: order.id,
    });

    await persistStore('order_cancelled');

    return NextResponse.json({
      ok: true,
      orderId: order.id,
      boxToken: order.boxToken,
      orderStatus: order.orderStatus,
      refundStatus: order.refundStatus,
      advancePaid: order.advancePaid,
    });
  } catch {
    return NextResponse.json(
      { error: 'Unable to cancel this order right now.' },
      { status: 500 }
    );
  }
}
