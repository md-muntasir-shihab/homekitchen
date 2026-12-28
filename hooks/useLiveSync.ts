'use client';

import { useEffect, useRef } from 'react';
import { getSupabaseBrowser } from '@/lib/supabase/browser';

interface UseLiveSyncOptions {
  enabled: boolean;
  onUpdate: () => void;
  /** Polling fallback interval (ms) while the tab is visible. */
  pollIntervalMs?: number;
}

/**
 * Dual-mode live sync hook built for both Vercel serverless and local dev:
 * 1. If NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY are configured,
 *    subscribes to Supabase Realtime on the non-sensitive `ghoroa_sync_signal` table.
 * 2. Otherwise connects to the local `/api/realtime/stream` SSE endpoint.
 * 3. Always keeps a visibility-aware polling fallback + focus/online refetch.
 */
export function useLiveSync({
  enabled,
  onUpdate,
  pollIntervalMs = 20_000,
}: UseLiveSyncOptions): void {
  const onUpdateRef = useRef(onUpdate);
  const lastVersionRef = useRef<number>(0);

  useEffect(() => {
    onUpdateRef.current = onUpdate;
  }, [onUpdate]);

  useEffect(() => {
    if (!enabled) return;

    const triggerUpdate = (incomingVersion?: number) => {
      if (typeof incomingVersion === 'number' && incomingVersion > 0) {
        if (incomingVersion <= lastVersionRef.current) return;
        lastVersionRef.current = incomingVersion;
      }
      onUpdateRef.current();
    };

    const supabase = getSupabaseBrowser();
    let es: EventSource | null = null;
    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;

    if (supabase) {
      channel = supabase
        .channel('ghoroa-sync-signal')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'ghoroa_sync_signal',
            filter: 'id=eq.primary',
          },
          (payload) => {
            const nextVersion = Number((payload.new as { version?: number } | null)?.version || 0);
            triggerUpdate(nextVersion > 0 ? nextVersion : undefined);
          }
        )
        .subscribe();
    } else {
      try {
        es = new EventSource('/api/realtime/stream');
        es.onmessage = (evt) => {
          try {
            const parsed = JSON.parse(evt.data);
            if (parsed?.type && parsed.type !== 'connected') {
              triggerUpdate(typeof parsed.version === 'number' ? parsed.version : undefined);
            }
          } catch {
            // Ignore malformed SSE event
          }
        };
      } catch {
        // EventSource unavailable — polling fallback handles updates
      }
    }

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        onUpdateRef.current();
      }
    }, Math.max(8_000, pollIntervalMs));

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        onUpdateRef.current();
      }
    };
    const handleOnline = () => {
      onUpdateRef.current();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);

    return () => {
      window.clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      if (es) es.close();
      if (channel && supabase) {
        void supabase.removeChannel(channel);
      }
    };
  }, [enabled, pollIntervalMs]);
}
