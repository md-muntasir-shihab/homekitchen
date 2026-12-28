type Listener = (event: { type: string; version: number; ts: string }) => void;

declare global {
  var _ghoroaListeners: Set<Listener> | undefined;
}

function getListeners(): Set<Listener> {
  if (!globalThis._ghoroaListeners) {
    globalThis._ghoroaListeners = new Set();
  }
  return globalThis._ghoroaListeners;
}

export function subscribeRealtime(listener: Listener): () => void {
  const listeners = getListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function broadcastRealtime(type: string, version: number): void {
  const payload = { type, version, ts: new Date().toISOString() };
  for (const listener of getListeners()) {
    try {
      listener(payload);
    } catch {
      // Ignore closed stream listener errors
    }
  }
}
