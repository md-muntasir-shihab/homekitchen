'use client';

import { useCallback, useSyncExternalStore } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PWAState {
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
}

const SERVER_PWA_SNAPSHOT: PWAState = {
  isInstallable: false,
  isInstalled: false,
  isIOS: false,
};

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let listenersInitialized = false;
let cachedSnapshot: PWAState | null = null;
const pwaListeners = new Set<() => void>();

function computePWAState(): PWAState {
  if (typeof window === 'undefined') return SERVER_PWA_SNAPSHOT;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    nav.standalone === true;
  const ua = window.navigator.userAgent;
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) &&
    !(window as unknown as { MSStream?: unknown }).MSStream;
  return {
    isInstallable: !isStandalone && deferredPrompt !== null,
    isInstalled: isStandalone,
    isIOS: !isStandalone && isIOS,
  };
}

function notifyPWAListeners() {
  cachedSnapshot = computePWAState();
  pwaListeners.forEach((listener) => listener());
}

function initPWAListeners() {
  if (listenersInitialized || typeof window === 'undefined') return;
  listenersInitialized = true;
  cachedSnapshot = computePWAState();

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    notifyPWAListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notifyPWAListeners();
  });

  const media = window.matchMedia('(display-mode: standalone)');
  const onMediaChange = () => notifyPWAListeners();
  if (media.addEventListener) {
    media.addEventListener('change', onMediaChange);
  }
}

if (typeof window !== 'undefined') {
  initPWAListeners();
}

function subscribePWA(callback: () => void) {
  initPWAListeners();
  pwaListeners.add(callback);
  return () => {
    pwaListeners.delete(callback);
  };
}

function getPWASnapshot(): PWAState {
  initPWAListeners();
  if (!cachedSnapshot) {
    cachedSnapshot = computePWAState();
  }
  return cachedSnapshot;
}

function getPWAServerSnapshot(): PWAState {
  return SERVER_PWA_SNAPSHOT;
}

export function usePWAInstall() {
  const state = useSyncExternalStore(
    subscribePWA,
    getPWASnapshot,
    getPWAServerSnapshot
  );

  const install = useCallback(async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    notifyPWAListeners();
    return outcome === 'accepted';
  }, []);

  return {
    isInstallable: state.isInstallable,
    isInstalled: state.isInstalled,
    isIOS: state.isIOS,
    install,
  };
}

function subscribeOnline(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function getOnlineSnapshot() {
  return typeof navigator !== 'undefined' ? navigator.onLine : true;
}

function getOnlineServerSnapshot() {
  return true;
}

export function useOnlineStatus() {
  return useSyncExternalStore(
    subscribeOnline,
    getOnlineSnapshot,
    getOnlineServerSnapshot
  );
}
