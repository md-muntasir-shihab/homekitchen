import RiderClient from '@/components/rider/RiderClient';

export const dynamic = 'force-dynamic';

export default function RiderPage() {
  const mapsApiKey = (
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();

  return <RiderClient mapsApiKey={mapsApiKey} />;
}
