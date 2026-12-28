import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/server/auth';
import {
  computeOrderPricingServer,
  getStore,
  persistStore,
  pushNotification,
  type CartSelectionInput,
  ensureStoreLoaded,
} from '@/lib/server/store';
import { BD_PHONE_REGEX, type MfsProvider, type OrderRecord } from '@/lib/types';
import { normalizeBdPhone, parseBanglaInt } from '@/lib/numerals';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  await ensureStoreLoaded();
  try {
    const body = await req.json();
    const slotId = String(body.slotId || '').trim();
    const customerName = String(body.customerName || '').trim().slice(0, 80);
    const customerPhone = normalizeBdPhone(String(body.customerPhone || '').trim());
    const zoneCode = String(body.zoneCode || '').trim().toUpperCase();
    const messAddress = String(body.messAddress || '').trim().slice(0, 160);
    const floorRoom = String(body.floorRoom || '').trim().slice(0, 60);
    const kitchenNote = String(body.kitchenNote || '').trim().slice(0, 120);
    const deliveryNote = String(body.deliveryNote || '').trim().slice(0, 180);
    const idempotencyKey = String(body.idempotencyKey || '').trim().slice(0, 80);
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    const selections = body.items as CartSelectionInput[];

    if (!customerName || customerName.length < 2) {
      return NextResponse.json({ error: 'Please enter your full name.' }, { status: 400 });
    }
    if (!BD_PHONE_REGEX.test(customerPhone)) {
      return NextResponse.json(
        { error: 'Please enter a valid 11-digit BD mobile number (e.g. 017XXXXXXXX).' },
        { status: 400 }
      );
    }
    if (!messAddress || messAddress.length < 3) {
      return NextResponse.json(
        { error: 'Please provide your mess, hall, or building address.' },
        { status: 400 }
      );
    }

    const ip = getClientIp(req);
    const rl = checkRateLimit(`order:${ip}:${customerPhone}`, 6, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many requests. Please wait ${rl.retryAfterSec}s before trying again.` },
        { status: 429 }
      );
    }

    const store = getStore();

    // Idempotency protection against double-click / duplicate submit
    if (idempotencyKey) {
      const existing = store.orders.find((o) => o.idempotencyKey === idempotencyKey);
      if (existing) {
        return NextResponse.json({ order: existing, duplicatePrevented: true }, { status: 200 });
      }
    }

    // Blacklist gate
    const existingCustomer = store.customers[customerPhone];
    if (existingCustomer?.riskLevel === 'blacklisted') {
      return NextResponse.json(
        {
          error:
            'This mobile number is restricted from ordering due to prior unresolved deliveries. Please call the helpline.',
        },
        { status: 403 }
      );
    }

    const promoCodeInput = body.promoCode ? String(body.promoCode).trim().toUpperCase().slice(0, 32) : undefined;
    const pricing = computeOrderPricingServer(
      store,
      slotId,
      zoneCode,
      customerPhone,
      selections,
      promoCodeInput
    );
    if (!pricing.ok) {
      return NextResponse.json({ error: pricing.error }, { status: pricing.status });
    }

    // Validate MFS advance payment if required or provided
    const rawProvider = body.mfsProvider ? String(body.mfsProvider).trim().toLowerCase() : '';
    const mfsProvider: MfsProvider | undefined =
      rawProvider === 'bkash' || rawProvider === 'nagad' || rawProvider === 'rocket'
        ? rawProvider
        : undefined;
    const mfsSenderNumber = normalizeBdPhone(String(body.mfsSenderNumber || '').trim()) || String(body.mfsSenderNumber || '').trim().slice(0, 20);
    const mfsTrxId = String(body.mfsTrxId || '').trim().toUpperCase().slice(0, 40);
    const advancePaidInput = Math.max(0, parseBanglaInt(body.advancePaid ?? 0, 0));

    const warningFlags: string[] = [];

    if (pricing.advanceRequired > 0) {
      if (!mfsProvider) {
        return NextResponse.json(
          { error: 'Please select bKash, Nagad, or Rocket for the required advance payment.' },
          { status: 400 }
        );
      }
      if (!mfsSenderNumber || mfsSenderNumber.length < 4) {
        return NextResponse.json(
          { error: 'Enter the MFS sender number or its last 4 digits.' },
          { status: 400 }
        );
      }
      if (!mfsTrxId || mfsTrxId.length < 5) {
        return NextResponse.json(
          { error: 'Enter a valid MFS Transaction ID (TrxID).' },
          { status: 400 }
        );
      }
      if (advancePaidInput < pricing.advanceRequired) {
        return NextResponse.json(
          {
            error: `Minimum advance payment required is ৳${pricing.advanceRequired}.`,
          },
          { status: 400 }
        );
      }
    }

    // Duplicate MFS Transaction-ID lock across today's & prior orders
    if (mfsTrxId) {
      const prevTrx = store.usedTrxIds[mfsTrxId];
      if (prevTrx) {
        pushNotification(store, {
          type: 'suspicious_trx',
          title: `Duplicate TrxID Blocked (${mfsTrxId})`,
          message: `${customerName} (${customerPhone}) tried reusing TrxID ${mfsTrxId} previously used on ${prevTrx.boxToken}.`,
          priority: 'critical',
          targetTab: 'orders',
          targetId: prevTrx.orderId,
        });
        await persistStore('suspicious_trx');
        return NextResponse.json(
          {
            error: `Transaction ID "${mfsTrxId}" was already used on an earlier order. Duplicate TrxIDs are rejected automatically.`,
          },
          { status: 409 }
        );
      }
    }

    if (pricing.advanceRequired === 0 && mfsTrxId && advancePaidInput <= 0) {
      return NextResponse.json(
        { error: 'Please enter the MFS advance amount paid for this Transaction ID.' },
        { status: 400 }
      );
    }

    const advancePaid = mfsTrxId ? Math.min(pricing.totalAmount, advancePaidInput) : 0;
    const hasMfsAdvance = Boolean(mfsTrxId && advancePaid > 0);
    const codDue = Math.max(0, pricing.totalAmount - advancePaid);

    if (pricing.forceFullAdvance) {
      warningFlags.push(
        `High-Risk Phone (${existingCustomer?.ghostedCount ?? 0} prior ghosted) — Full advance enforced`
      );
    }

    // Atomic capacity increment & sequential zone box token generation
    const slot = pricing.slot;
    slot.bookedPlates += pricing.totalBoxes;
    const nextSeq = (slot.zoneCounters[zoneCode] || 0) + 1;
    slot.zoneCounters[zoneCode] = nextSeq;
    const boxToken = `#${zoneCode}-${String(nextSeq).padStart(2, '0')}`;

    const fillPct = Math.round((slot.bookedPlates / slot.maxCapacity) * 100);
    if (slot.bookedPlates >= slot.maxCapacity) {
      slot.status = 'closed';
      pushNotification(store, {
        type: 'slot_capacity_alert',
        title: `${slot.title} Sold Out (100%)`,
        message: `Slot reached ${slot.maxCapacity}/${slot.maxCapacity} plates and closed automatically.`,
        priority: 'high',
        targetTab: 'slots',
        targetId: slot.id,
      });
    } else if (fillPct >= 90) {
      pushNotification(store, {
        type: 'slot_capacity_alert',
        title: `${slot.title} at ${fillPct}% Capacity`,
        message: `${slot.maxCapacity - slot.bookedPlates} plates remaining before automatic close.`,
        priority: 'high',
        targetTab: 'slots',
        targetId: slot.id,
      });
    }

    const safeLat =
      Number.isFinite(lat) && lat >= 20 && lat <= 27 ? lat : pricing.zone.sampleLat;
    const safeLng =
      Number.isFinite(lng) && lng >= 88 && lng <= 93 ? lng : pricing.zone.sampleLng;

    const nowIso = new Date().toISOString();
    const orderId = `ord-${crypto.randomBytes(4).toString('hex')}`;

    const order: OrderRecord = {
      id: orderId,
      boxToken,
      slotId: slot.id,
      slotTitle: slot.title,
      customerName,
      customerPhone,
      zoneCode: pricing.zone.code,
      zoneName: pricing.zone.name,
      messAddress,
      floorRoom,
      kitchenNote,
      deliveryNote,
      lat: safeLat,
      lng: safeLng,
      items: pricing.items,
      totalBoxes: pricing.totalBoxes,
      subtotal: pricing.subtotal,
      discountAmount: pricing.discountAmount > 0 ? pricing.discountAmount : undefined,
      promoCode: pricing.promoCode,
      packagingFee: pricing.packagingFee,
      deliveryFee: pricing.deliveryFee,
      freeDeliveryApplied: pricing.freeDeliveryApplied,
      totalAmount: pricing.totalAmount,
      advanceRequired: pricing.advanceRequired,
      advancePaid,
      codDue,
      mfsProvider: hasMfsAdvance ? mfsProvider : undefined,
      mfsSenderNumber: hasMfsAdvance ? mfsSenderNumber : undefined,
      mfsTrxId: hasMfsAdvance ? mfsTrxId : undefined,
      paymentStatus: hasMfsAdvance ? 'pending_verify' : 'cod_only',
      orderStatus: 'pending',
      refundStatus: 'none',
      placedAt: nowIso,
      idempotencyKey: idempotencyKey || undefined,
      warningFlags,
    };

    store.orders.unshift(order);

    if (pricing.promoId && Array.isArray(store.promoCodes)) {
      const promoRef = store.promoCodes.find((p) => p.id === pricing.promoId);
      if (promoRef) {
        promoRef.usedCount = (promoRef.usedCount || 0) + 1;
      }
    }

    if (hasMfsAdvance) {
      store.usedTrxIds[mfsTrxId] = {
        orderId,
        boxToken,
        placedAt: nowIso,
        amount: advancePaid,
      };
    }

    // Upsert Customer CRM profile (typed text address & delivery note ONLY — no GPS pins in CRM)
    if (!store.customers[customerPhone]) {
      store.customers[customerPhone] = {
        phone: customerPhone,
        name: customerName,
        zoneCode: pricing.zone.code,
        messAddress,
        floorRoom,
        savedDeliveryNote: deliveryNote || undefined,
        riskLevel: 'new',
        forceAdvance: false,
        deliveredCount: 0,
        ghostedCount: 0,
        totalSpent: 0,
        pastPins: [],
        adminNotes: '',
        lastOrderId: orderId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    } else {
      const cust = store.customers[customerPhone];
      cust.name = customerName;
      cust.zoneCode = pricing.zone.code;
      cust.messAddress = messAddress;
      cust.floorRoom = floorRoom;
      if (deliveryNote) {
        cust.savedDeliveryNote = deliveryNote;
      }
      cust.lastOrderId = orderId;
      cust.updatedAt = nowIso;
    }

    pushNotification(store, {
      type: pricing.forceFullAdvance ? 'high_risk_order' : 'new_order',
      title: pricing.forceFullAdvance
        ? `High-Risk Order Placed (${boxToken})`
        : `New Order Placed (${boxToken})`,
      message: `${customerName} (${pricing.zone.name}) ordered ${pricing.totalBoxes} box(es) · Total ৳${pricing.totalAmount}${
        mfsTrxId ? ` · ${mfsProvider?.toUpperCase()} ৳${advancePaid} (${mfsTrxId})` : ' · Full COD'
      }`,
      priority: pricing.forceFullAdvance ? 'critical' : mfsTrxId ? 'high' : 'normal',
      targetTab: 'orders',
      targetId: orderId,
    });

    await persistStore('order_created');

    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    console.error('Order placement failed:', error);
    return NextResponse.json(
      { error: 'Unable to submit order right now. Please try again.' },
      { status: 500 }
    );
  }
}
