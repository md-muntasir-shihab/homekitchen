import AdminClient from '@/components/admin/AdminClient';

export const dynamic = 'force-dynamic';

export default function AdminPage() {
  const mapsApiKey =
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    '';

  return <AdminClient mapsApiKey={mapsApiKey} />;
}
