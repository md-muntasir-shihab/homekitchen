import { NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/server/auth';
import { getStore, ensureStoreLoaded } from '@/lib/server/store';
import { normalizeBdPhone } from '@/lib/numerals';
import { BD_PHONE_REGEX, type PublicOrderTrackPayload } from '@/lib/types';

export const dynamic = 'force-dynamic';

const CONFIRMED_STATUSES = new Set([
  'approved',
  'packed',
  'out_for_delivery',
  'delivered',
  'returned',
  'unreachable',
]);

export async function GET(req: Request) {
  await ensureStoreLoaded();
  try {
    const url = new URL(req.url);
    const rawToken = String(url.searchParams.get('token') || '').trim();
    const rawOrderId = String(url.searchParams.get('orderId') || '').trim();
    const rawPhone = String(url.searchParams.get('phone') || '').trim();
    const phone = normalizeBdPhone(rawPhone);

    const ip = getClientIp(req);
    const rl = checkRateLimit(`track:${ip}`, 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many lookup attempts. Please wait ${rl.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    if (!BD_PHONE_REGEX.test(phone)) {
      return NextResponse.json(
        { error: 'Please enter the 11-digit mobile number used for this order.' },
        { status: 400 }
      );
    }

    const store = getStore();
    const normalizedToken = rawToken.toUpperCase().replace(/^#/, '');

    // Match strictly against orders owned by this phone number
    const matchingPhoneOrders = store.orders.filter((o) => o.customerPhone === phone);
    if (matchingPhoneOrders.length === 0) {
      return NextResponse.json(
        { error: 'No order found matching this phone number.' },
        { status: 404 }
      );
    }

    let order = matchingPhoneOrders[0]; // default to customer's most recent order if only phone given
    if (rawOrderId) {
      const byId = matchingPhoneOrders.find((o) => o.id === rawOrderId);
      if (!byId) {
        return NextResponse.json(
          { error: 'Order ID does not match this mobile number.' },
          { status: 404 }
        );
      }
      order = byId;
    } else if (normalizedToken) {
      const byToken = matchingPhoneOrders.find(
        (o) =>
          o.boxToken.toUpperCase().replace(/^#/, '') === normalizedToken ||
          o.id.toUpperCase() === normalizedToken
      );
      if (!byToken) {
        return NextResponse.json(
          { error: 'Box token does not match this mobile number.' },
          { status: 404 }
        );
      }
      order = byToken;
    }

    const isConfirmed = CONFIRMED_STATUSES.has(order.orderStatus);
    let riderInfo: PublicOrderTrackPayload['rider'] = null;

    if (isConfirmed && order.assignedRiderId) {
      const assigned = store.riders.find((r) => r.id === order.assignedRiderId);
      if (assigned) {
        const showLiveGps =
          order.orderStatus === 'out_for_delivery' && Boolean(assigned.liveLocation?.sharing);
        riderInfo = {
          name: assigned.name,
          phone: assigned.phone,
          liveLocation: showLiveGps ? assigned.liveLocation ?? null : null,
        };
      } else if (order.assignedRiderName && order.assignedRiderPhone) {
        riderInfo = {
          name: order.assignedRiderName,
          phone: order.assignedRiderPhone,
          liveLocation: null,
        };
      }
    }

    const slot = store.slots.find((s) => s.id === order.slotId);
    const slotCutoffIso = slot?.cutoffIso;
    const cutoffMs = slotCutoffIso ? Date.parse(slotCutoffIso) : NaN;
    const canSelfCancel =
      (order.orderStatus === 'pending' || order.orderStatus === 'approved') &&
      (!Number.isFinite(cutoffMs) || cutoffMs > Date.now());

    const payload: PublicOrderTrackPayload = {
      order: {
        id: order.id,
        boxToken: order.boxToken,
        slotTitle: order.slotTitle,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        zoneCode: order.zoneCode,
        zoneName: order.zoneName,
        messAddress: order.messAddress,
        floorRoom: order.floorRoom,
        deliveryNote: order.deliveryNote,
        lat: order.lat,
        lng: order.lng,
        items: order.items,
        totalBoxes: order.totalBoxes,
        subtotal: order.subtotal,
        discountAmount: order.discountAmount,
        promoCode: order.promoCode,
        packagingFee: order.packagingFee,
        deliveryFee: order.deliveryFee,
        freeDeliveryApplied: order.freeDeliveryApplied,
        totalAmount: order.totalAmount,
        advanceRequired: order.advanceRequired,
        advancePaid: order.advancePaid,
        codDue: order.codDue,
        mfsProvider: order.mfsProvider,
        mfsTrxId: order.mfsTrxId,
        paymentStatus: order.paymentStatus,
        orderStatus: order.orderStatus,
        refundStatus: order.refundStatus,
        slotCutoffIso,
        canSelfCancel,
        returnReason: order.returnReason,
        returnNote: order.returnNote,
        placedAt: order.placedAt,
        approvedAt: order.approvedAt,
        packedAt: order.packedAt,
        deliveredAt: order.deliveredAt,
        returnedAt: order.returnedAt,
        cancelledAt: order.cancelledAt,
      },
      rider: riderInfo,
      brand: {
        brandName: store.brand.brandName,
        brandNameEn: store.brand.brandNameEn,
        logoUrl: store.brand.logoUrl,
        helpline: store.brand.helpline,
        accentColor: store.brand.accentColor,
        campusName: store.brand.campusName,
        baseLat: store.brand.baseLat,
        baseLng: store.brand.baseLng,
      },
      serverTimeIso: new Date().toISOString(),
    };

    // Also include brief list of this phone's recent orders so customer can switch orders easily
    const recentOrders = matchingPhoneOrders.slice(0, 6).map((o) => ({
      id: o.id,
      boxToken: o.boxToken,
      orderStatus: o.orderStatus,
      totalAmount: o.totalAmount,
      placedAt: o.placedAt,
    }));

    return NextResponse.json(
      { ...payload, recentOrders },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'Unable to fetch order status right now.' },
      { status: 500 }
    );
  }
}
