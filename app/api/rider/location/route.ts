import { NextResponse } from 'next/server';
import { requireRiderSession } from '@/lib/server/guards';
import { getStore, persistStore, ensureStoreLoaded } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  await ensureStoreLoaded();
  const auth = await requireRiderSession(req);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const sharing = Boolean(body.sharing);
    const store = getStore();
    const rider = store.riders.find((r) => r.id === auth.session.riderId);
    if (!rider) {
      return NextResponse.json({ error: 'Rider account not found.' }, { status: 404 });
    }

    const nowIso = new Date().toISOString();

    if (!sharing) {
      rider.liveLocation = {
        lat: rider.liveLocation?.lat ?? store.brand.baseLat,
        lng: rider.liveLocation?.lng ?? store.brand.baseLng,
        accuracy: rider.liveLocation?.accuracy,
        updatedAt: nowIso,
        sharing: false,
      };
      await persistStore('rider_location_stopped');
      return NextResponse.json({ liveLocation: rider.liveLocation });
    }

    const lat = Number(body.lat);
    const lng = Number(body.lng);
    const accuracyRaw = Number(body.accuracy);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return NextResponse.json({ error: 'Valid GPS coordinates are required.' }, { status: 400 });
    }

    rider.liveLocation = {
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      accuracy: Number.isFinite(accuracyRaw) && accuracyRaw >= 0 ? Math.round(accuracyRaw) : undefined,
      updatedAt: nowIso,
      sharing: true,
    };

    await persistStore('rider_location_updated');
    return NextResponse.json({ liveLocation: rider.liveLocation });
  } catch {
    return NextResponse.json({ error: 'Unable to update live location.' }, { status: 500 });
  }
}
