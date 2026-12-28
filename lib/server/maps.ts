/**
 * Unified Google Maps API key resolution across SSR pages and server API routes.
 *
 * - Browser maps (Maps JS API) prefer NEXT_PUBLIC_GOOGLE_MAPS_API_KEY so you can
 *   restrict the public key by HTTP referrer (*.vercel.app / custom domain).
 * - Server route optimization (Routes API v2) prefers GOOGLE_MAPS_API_KEY so you
 *   can keep the server key strictly off the client bundle.
 */
export function getBrowserMapsApiKey(): string {
  return (
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
}

export function getServerRoutesApiKey(): string {
  return (
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
}

export function getMapsConfigStatus(): {
  browserConfigured: boolean;
  serverRoutesConfigured: boolean;
} {
  return {
    browserConfigured: Boolean(getBrowserMapsApiKey()),
    serverRoutesConfigured: Boolean(getServerRoutesApiKey()),
  };
}
