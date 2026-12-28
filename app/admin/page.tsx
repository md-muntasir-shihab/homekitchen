import AdminClient from '@/components/admin/AdminClient';
import { getBrowserMapsApiKey } from '@/lib/server/maps';

export const dynamic = 'force-dynamic';

export default function AdminPage() {
  return <AdminClient mapsApiKey={getBrowserMapsApiKey()} />;
}
