import RiderClient from '@/components/rider/RiderClient';
import { getBrowserMapsApiKey } from '@/lib/server/maps';

export const dynamic = 'force-dynamic';

export default function RiderPage() {
  return <RiderClient mapsApiKey={getBrowserMapsApiKey()} />;
}
