import { NextResponse } from 'next/server';
import { requireRiderSession } from '@/lib/server/guards';
import {
  getStore,
  persistStore,
  pushNotification,
  pushRiderActivity,
  ensureStoreLoaded,
} from '@/lib/server/store';
import { parseBanglaInt } from '@/lib/numerals';

export const dynamic = 'force-dynamic';

const DHAKA_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Dhaka',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function toDhakaDateStr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return DHAKA_DATE_FMT.format(d);
}

export async function GET(req: Request) {
  await ensureStoreLoaded();
  const auth = await requireRiderSession(req);
  if (!auth.ok) return auth.response;

  const store = getStore();
  const rider = store.riders.find((r) => r.id === auth.session.riderId);
  if (!rider) {
    return NextResponse.json({ error: 'Rider account not found.' }, { status: 404 });
  }

  const assignedOrders = store.orders
    .filter((o) => o.assignedRiderId === rider.id)
    .sort((a, b) => {
      const rank = (s: string) =>
        s === 'out_for_delivery'
          ? 0
          : s === 'packed'
            ? 1
            : s === 'returned' || s === 'unreachable'
              ? 2
              : 3;
      const diff = rank(a.orderStatus) - rank(b.orderStatus);
      if (diff !== 0) return diff;
      return new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime();
    });

  const delivered = assignedOrders.filter((o) => o.orderStatus === 'delivered');
  const returned = assignedOrders.filter(
    (o) => o.orderStatus === 'returned' || o.orderStatus === 'unreachable'
  );
  const activeCount = assignedOrders.filter(
    (o) => o.orderStatus === 'out_for_delivery' || o.orderStatus === 'packed'
  ).length;
  const totalCodCollected = delivered.reduce(
    (sum, o) => sum + (o.cashCollectedByRider ?? o.codDue),
    0
  );
  const activeDeliveryDates = new Set(
    delivered.map((o) => toDhakaDateStr(o.placedAt)).filter(Boolean)
  );
  const riderCommissionEarned =
    delivered.length * rider.commissionPerDelivery +
    activeDeliveryDates.size * rider.shiftBonus;

  const activityLogs = (store.riderActivityLogs || [])
    .filter((a) => a.riderId === rider.id)
    .slice(0, 200);
  const settlements = (store.riderSettlements || [])
    .filter((s) => s.riderId === rider.id)
    .slice(0, 60);
  const totalSettledHandover = (store.riderSettlements || [])
    .filter((s) => s.riderId === rider.id)
    .reduce((sum, s) => sum + (s.netCashHandedOver || 0), 0);
  const totalSettledPayable = (store.riderSettlements || [])
    .filter((s) => s.riderId === rider.id)
    .reduce((sum, s) => sum + (s.netPayableToRider || 0), 0);
  const grossNetHandover = Math.max(0, totalCodCollected - riderCommissionEarned);
  const netCashToHandOver = Math.max(0, grossNetHandover - totalSettledHandover);
  const payableToRider = Math.max(
    0,
    Math.max(0, riderCommissionEarned - totalCodCollected) - totalSettledPayable
  );

  const { passwordHash: _ph, ...safeRider } = rider;

  return NextResponse.json(
    {
      rider: safeRider,
      brand: {
        brandName: store.brand.brandName,
        brandNameEn: store.brand.brandNameEn,
        helpline: store.brand.helpline,
        accentColor: store.brand.accentColor,
        baseLat: store.brand.baseLat,
        baseLng: store.brand.baseLng,
      },
      orders: assignedOrders,
      activityLogs,
      settlements,
      summary: {
        activeCount,
        deliveredCount: delivered.length,
        returnedCount: returned.length,
        totalCodCollected,
        riderCommissionEarned,
        netCashToHandOver,
        payableToRider,
        totalSettledHandover,
      },
      serverTimeIso: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: Request) {
  await ensureStoreLoaded();
  const auth = await requireRiderSession(req);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const orderId = String(body.orderId || '');
    const action = String(body.action || '');
    const store = getStore();
    const rider = store.riders.find((r) => r.id === auth.session.riderId);
    const order = store.orders.find(
      (o) => o.id === orderId && o.assignedRiderId === auth.session.riderId
    );

    if (!order || !rider) {
      return NextResponse.json(
        { error: 'Assigned order not found for your rider account.' },
        { status: 404 }
      );
    }

    const nowIso = new Date().toISOString();

    if (action === 'mark_delivered') {
      const cashCollected = Math.max(
        0,
        parseBanglaInt(body.cashCollected ?? order.codDue, order.codDue)
      );
      const wasDelivered = order.orderStatus === 'delivered';
      order.orderStatus = 'delivered';
      order.deliveredAt = nowIso;
      order.cashCollectedByRider = cashCollected;

      const cust = store.customers[order.customerPhone];
      if (cust && !wasDelivered) {
        cust.deliveredCount += 1;
        cust.totalSpent += order.totalAmount;
        if (cust.deliveredCount >= 3 && cust.riskLevel === 'new') {
          cust.riskLevel = 'trusted';
        }
        cust.updatedAt = nowIso;
      }

      if (!wasDelivered) {
        pushRiderActivity(store, {
          riderId: rider.id,
          riderName: rider.name,
          action: 'delivered',
          orderId: order.id,
          boxToken: order.boxToken,
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          zoneName: order.zoneName,
          messAddress: order.messAddress,
          codCollected: cashCollected,
          earningsImpact: rider.commissionPerDelivery,
        });
      }

      await persistStore('rider_delivered');
      return NextResponse.json({ order });
    }

    if (action === 'mark_returned' || action === 'mark_unreachable') {
      const reason = String(
        body.reason ||
          (action === 'mark_unreachable' ? 'Phone off / No response' : 'Delivery failed / returned')
      )
        .trim()
        .slice(0, 100);
      const note = String(body.note || '').trim().slice(0, 220);
      const wasFailed =
        order.orderStatus === 'returned' || order.orderStatus === 'unreachable';

      order.orderStatus = action === 'mark_returned' ? 'returned' : 'unreachable';
      order.returnReason = reason;
      order.returnNote = note || undefined;
      order.returnedAt = nowIso;
      order.returnedByRiderId = rider.id;

      const summaryFlag = `Delivery return (${reason})${note ? `: ${note}` : ''}`;
      if (!order.warningFlags.includes(summaryFlag)) {
        order.warningFlags.push(summaryFlag);
      }

      const cust = store.customers[order.customerPhone];
      if (cust && !wasFailed) {
        cust.ghostedCount += 1;
        if (cust.ghostedCount >= 2) {
          cust.riskLevel = 'high';
          cust.forceAdvance = true;
        }
        cust.updatedAt = nowIso;
      }

      pushRiderActivity(store, {
        riderId: rider.id,
        riderName: rider.name,
        action: action === 'mark_returned' ? 'returned' : 'unreachable',
        orderId: order.id,
        boxToken: order.boxToken,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        zoneName: order.zoneName,
        messAddress: order.messAddress,
        reason,
        note: note || undefined,
      });

      pushNotification(store, {
        type: 'customer_unreachable',
        title: `Order Returned (${order.boxToken}) — ${reason}`,
        message: `${rider.name} could not deliver ${order.boxToken} to ${order.customerName} (${order.customerPhone}) in ${order.zoneName}.${note ? ` Note: ${note}` : ''}`,
        priority: 'critical',
        targetTab: 'orders',
        targetId: order.id,
      });

      await persistStore(action === 'mark_returned' ? 'rider_returned' : 'rider_unreachable');
      return NextResponse.json({ order });
    }

    return NextResponse.json({ error: 'Unsupported rider action.' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Unable to update delivery status.' }, { status: 500 });
  }
}
