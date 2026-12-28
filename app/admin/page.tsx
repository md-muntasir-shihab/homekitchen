import AdminClient from '@/components/admin/AdminClient';
import { getBrowserMapsApiKey } from '@/lib/server/maps';
import { ensureStoreLoaded } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  await ensureStoreLoaded();
  return <AdminClient mapsApiKey={getBrowserMapsApiKey()} />;
}
