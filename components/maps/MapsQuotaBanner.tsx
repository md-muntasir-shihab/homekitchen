'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, ExternalLink } from 'lucide-react';

declare global {
  interface Window {
    gm_authFailure?: () => void;
  }
}

export const GMP_QUOTA_EVENT = 'gmp-quota-exceeded';

export function emitGmpQuotaExceeded(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(GMP_QUOTA_EVENT));
  }
}

/**
 * Two-Tier In-App Quota & Auth Failure Banner for Google Maps Platform Demo Keys.
 * Detects Maps JS gm_authFailure, OverQuotaMapError logs, and REST 429/RESOURCE_EXHAUSTED events.
 */
export default function MapsQuotaBanner() {
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    const prevAuthFailure = window.gm_authFailure;
    window.gm_authFailure = () => {
      setQuotaExceeded(true);
      if (typeof prevAuthFailure === 'function') {
        prevAuthFailure();
      }
    };

    const origConsoleError = console.error;
    console.error = (...args: unknown[]) => {
      const joined = args.map((a) => String(a ?? '')).join(' ');
      if (
        joined.includes('OverQuotaMapError') ||
        joined.includes('RESOURCE_EXHAUSTED') ||
        joined.includes('quota')
      ) {
        setQuotaExceeded(true);
      }
      origConsoleError.apply(console, args);
    };

    const handleCustomEvent = () => setQuotaExceeded(true);
    window.addEventListener(GMP_QUOTA_EVENT, handleCustomEvent);

    return () => {
      window.gm_authFailure = prevAuthFailure;
      console.error = origConsoleError;
      window.removeEventListener(GMP_QUOTA_EVENT, handleCustomEvent);
    };
  }, []);

  if (!quotaExceeded) return null;

  return (
    <div
      role="alert"
      className="sticky top-0 z-50 w-full bg-amber-50 border-b border-amber-300 px-4 py-2.5 text-amber-950"
    >
      <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-start sm:items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
          <span>
            Google Maps demo key quota has been reached or authentication failed. You can continue
            using address text or configure your own Google Maps Platform API key.
          </span>
        </div>
        <a
          href="https://developers.google.com/maps/documentation/javascript/error-messages?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-amber-900 underline underline-offset-2 shrink-0"
        >
          <span>Quota details</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </div>
  );
}
