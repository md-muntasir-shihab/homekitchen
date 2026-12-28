import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'ঘরোয়া — Homemade Meal Pre-Order & Dispatch',
    short_name: 'ঘরোয়া',
    description:
      'White-label homemade meal pre-order, kitchen batch dispatch, and offline-capable rider delivery platform.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#FAF9F7',
    theme_color: '#B45309',
    orientation: 'portrait',
    icons: [
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'আজকের মেনু · Today Menu',
        short_name: 'মেনু',
        url: '/#todays-menu',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'অর্ডার ট্র্যাক · Track Order',
        short_name: 'ট্র্যাক',
        url: '/track',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
  };
}
