'use client';

export type BrowserNotifPermission = NotificationPermission | 'unsupported';

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): BrowserNotifPermission {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotifPermission> {
  if (!isNotificationSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export interface BrowserNotificationOptions {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}

export async function sendBrowserNotification({
  title,
  body,
  tag,
  url = '/track',
}: BrowserNotificationOptions): Promise<boolean> {
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag,
          data: { url },
        });
        return true;
      }
    }
  } catch {
    // Fall back to direct Notification constructor
  }

  try {
    const n = new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag,
    });
    n.onclick = () => {
      window.focus();
      if (url && window.location.pathname + window.location.search !== url) {
        window.location.href = url;
      }
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}
