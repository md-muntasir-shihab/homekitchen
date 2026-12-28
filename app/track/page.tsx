import React from 'react';
import { getStore, ensureStoreLoaded } from '@/lib/server/store';
import OrderTrackClient from '@/components/track/OrderTrackClient';

export const dynamic = 'force-dynamic';

export default async function TrackOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ phone?: string; token?: string; orderId?: string }>;
}) {
  const sp = await searchParams;
  await ensureStoreLoaded();
  const store = getStore();
  const mapsApiKey =
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    '';

  return (
    <OrderTrackClient
      brand={store.brand}
      zones={store.zones.filter((z) => z.active)}
      slots={store.slots}
      menuItems={store.menuItems.filter((m) => m.active)}
      serverTimeIso={new Date().toISOString()}
      mapsApiKey={mapsApiKey}
      initialPhone={typeof sp.phone === 'string' ? sp.phone : ''}
      initialToken={typeof sp.token === 'string' ? sp.token : ''}
      initialOrderId={typeof sp.orderId === 'string' ? sp.orderId : ''}
    />
  );
}
