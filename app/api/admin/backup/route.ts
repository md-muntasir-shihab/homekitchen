import { NextResponse } from 'next/server';
import { requireStaffSession, sanitizeStoreForAdmin } from '@/lib/server/guards';
import {
  getDhakaDateStr,
  getStore,
  persistStore,
  pushAuditLog,
  replaceStoreState,
  ensureStoreLoaded,
} from '@/lib/server/store';
import type { StoreState } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  await ensureStoreLoaded();
  const auth = await requireStaffSession(req, ['owner', 'manager']);
  if (!auth.ok) return auth.response;

  const store = getStore();
  const dateStr = getDhakaDateStr(new Date());
  const payload = {
    app: 'ghoroa',
    exportedAt: new Date().toISOString(),
    exportedBy: auth.session.name,
    data: store,
  };

  pushAuditLog(store, {
    actorName: auth.session.name,
    actorRole: auth.session.role,
    action: 'EXPORT_BACKUP',
    targetType: 'backup',
    targetId: `backup-${dateStr}`,
    details: `Downloaded full JSON backup (${store.orders.length} orders, ${store.menuItems.length} dishes).`,
  });
  await persistStore('backup_exported');

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="ghoroa-backup-${dateStr}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}

export async function POST(req: Request) {
  await ensureStoreLoaded();
  const auth = await requireStaffSession(req, ['owner', 'manager']);
  if (!auth.ok) return auth.response;

  try {
    const raw = await req.json();
    const candidate = (raw && typeof raw === 'object' && 'data' in raw ? raw.data : raw) as Partial<StoreState>;

    if (
      !candidate ||
      typeof candidate !== 'object' ||
      !candidate.brand ||
      !Array.isArray(candidate.slots) ||
      !Array.isArray(candidate.zones) ||
      !Array.isArray(candidate.menuItems) ||
      !Array.isArray(candidate.orders) ||
      !Array.isArray(candidate.staffUsers)
    ) {
      return NextResponse.json(
        { error: 'Invalid backup file format. Required store sections are missing.' },
        { status: 400 }
      );
    }

    const hasActiveOwner = candidate.staffUsers.some(
      (u) => u && u.active !== false && u.role === 'owner'
    );
    if (!hasActiveOwner) {
      return NextResponse.json(
        { error: 'Restore aborted: backup must include at least one active owner account.' },
        { status: 400 }
      );
    }

    const restored = replaceStoreState(candidate as StoreState);
    pushAuditLog(restored, {
      actorName: auth.session.name,
      actorRole: auth.session.role,
      action: 'RESTORE_BACKUP',
      targetType: 'backup',
      targetId: `restore-${getDhakaDateStr(new Date())}`,
      details: `Restored backup (${restored.orders.length} orders, ${restored.menuItems.length} dishes). Safety copy saved.`,
    });
    await persistStore('backup_restored');

    return NextResponse.json({
      ok: true,
      restoredAt: new Date().toISOString(),
      state: sanitizeStoreForAdmin(restored),
    });
  } catch (error) {
    console.error('Backup restore failed:', error);
    return NextResponse.json(
      { error: 'Unable to parse or restore the uploaded backup JSON.' },
      { status: 400 }
    );
  }
}
