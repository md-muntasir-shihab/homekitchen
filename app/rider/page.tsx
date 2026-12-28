import RiderClient from '@/components/rider/RiderClient';
import { getBrowserMapsApiKey } from '@/lib/server/maps';
import { ensureStoreLoaded } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

export default async function RiderPage() {
  await ensureStoreLoaded();
  return <RiderClient mapsApiKey={getBrowserMapsApiKey()} />;
}
