import { NextResponse } from 'next/server';
import {
  extractBearerToken,
  verifySessionToken,
  type RiderSession,
  type StaffSession,
} from './auth';
import { ensureStoreLoaded } from './store';
import type { StaffRole, StoreState } from '@/lib/types';

export async function requireStaffSession(
  req: Request,
  allowedRoles?: StaffRole[]
): Promise<{ ok: true; session: StaffSession } | { ok: false; response: NextResponse }> {
  const token = extractBearerToken(req);
  if (!token) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }),
    };
  }
  const session = verifySessionToken(token);
  if (!session || session.scope !== 'staff') {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Invalid or expired staff session.' }, { status: 401 }),
    };
  }
  const store = await ensureStoreLoaded();
  const user = store.staffUsers.find((u) => u.id === session.userId && u.active);
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Staff account is inactive.' }, { status: 403 }),
    };
  }
  const currentSv = typeof user.sessionVersion === 'number' ? user.sessionVersion : 0;
  if (session.sv !== currentSv) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Session was revoked or expired. Please sign in again.' },
        { status: 401 }
      ),
    };
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Your role does not have permission for this action.' },
        { status: 403 }
      ),
    };
  }
  return { ok: true, session: { ...session, role: user.role, name: user.name, sv: currentSv } };
}

export async function requireRiderSession(
  req: Request
): Promise<{ ok: true; session: RiderSession } | { ok: false; response: NextResponse }> {
  const token = extractBearerToken(req);
  if (!token) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Rider authentication required.' }, { status: 401 }),
    };
  }
  const session = verifySessionToken(token);
  if (!session || session.scope !== 'rider') {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Invalid or expired rider session.' }, { status: 401 }),
    };
  }
  const store = await ensureStoreLoaded();
  const rider = store.riders.find((r) => r.id === session.riderId && r.active);
  if (!rider) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Rider account is inactive.' }, { status: 403 }),
    };
  }
  const currentSv = typeof rider.sessionVersion === 'number' ? rider.sessionVersion : 0;
  if (session.sv !== currentSv) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Session was revoked or expired. Please sign in again.' },
        { status: 401 }
      ),
    };
  }
  return { ok: true, session: { ...session, name: rider.name, sv: currentSv } };
}

export function sanitizeStoreForAdmin(store: StoreState) {
  return {
    brand: store.brand,
    zones: store.zones,
    slots: store.slots,
    categories: store.categories,
    menuItems: store.menuItems,
    kitchenFormulas: store.kitchenFormulas,
    orders: store.orders,
    customers: store.customers,
    riders: store.riders.map(({ passwordHash: _ph, ...rest }) => rest),
    riderSettlements: store.riderSettlements,
    riderActivityLogs: store.riderActivityLogs,
    staffUsers: store.staffUsers.map(({ passwordHash: _ph, ...rest }) => rest),
    expenses: store.expenses,
    promoCodes: store.promoCodes || [],
    notifications: store.notifications,
    auditLogs: store.auditLogs,
    historicalMetrics: store.historicalMetrics,
    version: store.version,
    serverTimeIso: new Date().toISOString(),
  };
}
