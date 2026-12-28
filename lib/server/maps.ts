import { decryptSecret, maskKeyHint } from './crypto';
import { getStore } from './store';

export type KeySource = 'admin_panel' | 'env' | 'missing';

function getStoredBrowserOverride(): string {
  try {
    return getStore().integrations?.browserMapsApiKey?.trim() || '';
  } catch {
    return '';
  }
}

function getStoredServerOverride(): string {
  try {
    const enc = getStore().integrations?.serverRoutesApiKeyEnc;
    return decryptSecret(enc)?.trim() || '';
  } catch {
    return '';
  }
}

function getEnvBrowserKey(): string {
  return (
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
}

function getEnvServerKey(): string {
  return (
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
}

/**
 * Unified Google Maps API key resolution across SSR pages and server API routes.
 *
 * - Prefers Owner-configured overrides saved in the Admin Setup tab.
 * - Falls back seamlessly to Vercel/server environment variables.
 */
export function getBrowserMapsApiKey(): string {
  return getStoredBrowserOverride() || getEnvBrowserKey();
}

export function getServerRoutesApiKey(): string {
  return getStoredServerOverride() || getEnvServerKey();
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

export function getMapsKeySources(): {
  browserSource: KeySource;
  serverSource: KeySource;
  browserConfigured: boolean;
  serverConfigured: boolean;
  browserHint: string;
  serverHint: string;
  updatedAt?: string;
  updatedBy?: string;
} {
  const browserOverride = getStoredBrowserOverride();
  const browserEnv = getEnvBrowserKey();
  const browserSource: KeySource = browserOverride
    ? 'admin_panel'
    : browserEnv
      ? 'env'
      : 'missing';

  const serverOverride = getStoredServerOverride();
  const serverEnv = getEnvServerKey();
  const serverSource: KeySource = serverOverride
    ? 'admin_panel'
    : serverEnv
      ? 'env'
      : 'missing';

  let meta: { serverRoutesKeyHint?: string; updatedAt?: string; updatedBy?: string } = {};
  try {
    const integrations = getStore().integrations;
    meta = {
      serverRoutesKeyHint: integrations?.serverRoutesKeyHint,
      updatedAt: integrations?.updatedAt,
      updatedBy: integrations?.updatedBy,
    };
  } catch {
    meta = {};
  }

  return {
    browserSource,
    serverSource,
    browserConfigured: browserSource !== 'missing',
    serverConfigured: serverSource !== 'missing',
    browserHint: maskKeyHint(browserOverride || browserEnv),
    serverHint:
      serverSource === 'admin_panel'
        ? meta.serverRoutesKeyHint || maskKeyHint(serverOverride)
        : maskKeyHint(serverEnv),
    updatedAt: meta.updatedAt,
    updatedBy: meta.updatedBy,
  };
}
