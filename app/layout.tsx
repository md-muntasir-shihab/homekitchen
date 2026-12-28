import type { Metadata, Viewport } from 'next';
import { Hind_Siliguri, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import { PWARegisterAndOffline } from '@/components/pwa/PWARegisterAndOffline';
import { CartProvider } from '@/components/storefront/CartProvider';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const hindSiliguri = Hind_Siliguri({
  subsets: ['bengali', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-bn',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'ঘরোয়া — Homemade Meal Pre-Order & Dispatch',
  description:
    'White-label homemade meal pre-order, kitchen production, rider dispatch, and daily profit accounting platform preloaded for Khulna University (KU).',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'ঘরোয়া',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    title: 'ঘরোয়া — Homemade Meal Pre-Order & Dispatch',
    description:
      'Fresh homemade campus meals with 0.5-step Bangla/English ordering, kitchen batch dispatch, and live delivery tracking.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ঘরোয়া — Homemade Meal Pre-Order & Dispatch',
    description:
      'Fresh homemade campus meals with 0.5-step Bangla/English ordering, kitchen batch dispatch, and live delivery tracking.',
  },
};

export const viewport: Viewport = {
  themeColor: '#B45309',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="bn"
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${hindSiliguri.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#FAF9F7] text-slate-900 font-sans antialiased selection:bg-amber-100 selection:text-amber-950"
      >
        <CartProvider>
          <PWARegisterAndOffline />
          {children}
        </CartProvider>
      </body>
    </html>
  );
}
