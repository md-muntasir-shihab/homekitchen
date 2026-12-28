'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, ExternalLink } from 'lucide-react';

declare global {
  interface Window {
    gm_authFailure?: () => void;
    __gmpIssue?: 'quota' | 'auth' | null;
  }
}

export const GMP_QUOTA_EVENT = 'gmp-quota-exceeded';
export const GMP_AUTH_EVENT = 'gmp-auth-failure';

export function emitGmpQuotaExceeded(): void {
  if (typeof window !== 'undefined') {
    window.__gmpIssue = 'quota';
    window.dispatchEvent(new CustomEvent(GMP_QUOTA_EVENT));
  }
}

export function emitGmpAuthFailure(): void {
  if (typeof window !== 'undefined') {
    window.__gmpIssue = 'auth';
    window.dispatchEvent(new CustomEvent(GMP_AUTH_EVENT));
  }
}

function isAuthErrorText(text: string): boolean {
  return (
    text.includes('RefererNotAllowedMapError') ||
    text.includes('ApiNotActivatedMapError') ||
    text.includes('InvalidKeyMapError') ||
    text.includes('BillingNotEnabledMapError') ||
    text.includes('ApiTargetBlockedMapError')
  );
}

function isQuotaErrorText(text: string): boolean {
  return (
    text.includes('OverQuotaMapError') ||
    text.includes('RESOURCE_EXHAUSTED') ||
    text.includes('quota')
  );
}

/**
 * Shared hook allowing any map component to switch cleanly into fallback mode
 * when Google Maps JS rejects the API key/referrer or runs out of quota.
 */
export function useGoogleMapsHealth(): 'quota' | 'auth' | null {
  const [issue, setIssue] = useState<'quota' | 'auth' | null>(() => {
    if (typeof window === 'undefined') return null;
    return window.__gmpIssue ?? null;
  });

  useEffect(() => {
    const prevAuthFailure = window.gm_authFailure;
    window.gm_authFailure = () => {
      window.__gmpIssue = 'auth';
      setIssue('auth');
      window.dispatchEvent(new CustomEvent(GMP_AUTH_EVENT));
      if (typeof prevAuthFailure === 'function') {
        prevAuthFailure();
      }
    };

    const origConsoleError = console.error;
    console.error = (...args: unknown[]) => {
      const joined = args.map((a) => String(a ?? '')).join(' ');
      if (isAuthErrorText(joined)) {
        window.__gmpIssue = 'auth';
        setIssue('auth');
        window.dispatchEvent(new CustomEvent(GMP_AUTH_EVENT));
      } else if (isQuotaErrorText(joined)) {
        window.__gmpIssue = 'quota';
        setIssue('quota');
      }
      origConsoleError.apply(console, args);
    };

    const handleQuota = () => setIssue('quota');
    const handleAuth = () => setIssue('auth');
    window.addEventListener(GMP_QUOTA_EVENT, handleQuota);
    window.addEventListener(GMP_AUTH_EVENT, handleAuth);

    return () => {
      window.gm_authFailure = prevAuthFailure;
      console.error = origConsoleError;
      window.removeEventListener(GMP_QUOTA_EVENT, handleQuota);
      window.removeEventListener(GMP_AUTH_EVENT, handleAuth);
    };
  }, []);

  return issue;
}

/**
 * Two-Tier In-App Quota & Auth Failure Banner for Google Maps Platform Keys.
 * Detects Maps JS gm_authFailure, OverQuotaMapError logs, and REST 429/RESOURCE_EXHAUSTED events.
 */
export default function MapsQuotaBanner() {
  const issue = useGoogleMapsHealth();

  if (!issue) return null;

  return (
    <div
      role="alert"
      className="sticky top-0 z-50 w-full bg-amber-50 border-b border-amber-300 px-4 py-2.5 text-amber-950"
    >
      <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-start sm:items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
          <span>
            {issue === 'auth'
              ? 'Google Maps authentication failed on this domain. Fallback pin & route controls are active — allow this domain under HTTP referrers and enable Maps JavaScript API + billing to restore live tiles.'
              : 'Google Maps quota has been reached. Estimated route ordering and direct Google Maps links remain active.'}
          </span>
        </div>
        <a
          href={
            issue === 'auth'
              ? 'https://developers.google.com/maps/documentation/javascript/error-messages#referer-not-allowed-map-error'
              : 'https://developers.google.com/maps/documentation/javascript/error-messages?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors'
          }
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-amber-900 underline underline-offset-2 shrink-0"
        >
          <span>{issue === 'auth' ? 'Fix guide' : 'Quota details'}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </div>
  );
}
