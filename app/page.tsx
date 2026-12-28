import StorefrontClient from '@/components/storefront/StorefrontClient';
import { getBrowserMapsApiKey } from '@/lib/server/maps';
import { getStore, ensureStoreLoaded } from '@/lib/server/store';
import type { PublicStorePayload } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  await ensureStoreLoaded();
  const store = getStore();
  const initialData: PublicStorePayload = {
    brand: store.brand,
    zones: store.zones.filter((z) => z.active),
    slots: store.slots,
    categories: store.categories
      .filter((c) => c.active)
      .sort((a, b) => a.sortOrder - b.sortOrder),
    menuItems: store.menuItems.filter((m) => m.active),
    serverTimeIso: new Date().toISOString(),
  };

  const mapsApiKey = getBrowserMapsApiKey();

  return <StorefrontClient initialData={initialData} mapsApiKey={mapsApiKey} />;
}
