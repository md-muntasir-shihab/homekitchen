'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  MapPin,
  Palette,
  RefreshCw,
  Route,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import DeliveryPinPicker from '@/components/maps/DeliveryPinPicker';
import type { AdminLang } from './types';

interface EnvChecklistItem {
  key: string;
  group: 'database' | 'security' | 'maps' | 'optional';
  required: boolean;
  configured: boolean;
  purposeEn: string;
  purposeBn: string;
  noteEn?: string;
}

interface SetupPayload {
  maps: {
    browserSource: 'admin_panel' | 'env' | 'missing';
    serverSource: 'admin_panel' | 'env' | 'missing';
    browserConfigured: boolean;
    serverConfigured: boolean;
    browserHint: string;
    serverHint: string;
    updatedAt?: string;
    updatedBy?: string;
    hasStableEncryptionKey: boolean;
    referrerHints: string[];
  };
  kitchen: {
    baseLat: number;
    baseLng: number;
    campusName: string;
  };
  storage: {
    mode: 'supabase' | 'local';
    reachable: boolean;
    version?: number;
    error?: string;
    supabaseConfigured: boolean;
    latencyMs: number;
  };
  envChecklist: EnvChecklistItem[];
  isVercel: boolean;
  serverTimeIso: string;
}

interface DiagnosticResult {
  ok: boolean;
  latencyMs: number;
  message: string;
  checkedAt: string;
}

interface SetupIntegrationsTabProps {
  authToken: string;
  mapsApiKey: string;
  lang: AdminLang;
  onJumpToTab: (tab: 'hero_brand' | 'slots_zones') => void;
  onSetupChanged: () => void;
}

const ENV_TEMPLATE = `# Required Production Database (Supabase)
NEXT_PUBLIC_SUPABASE_URL="https://YOUR_PROJECT.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_KEY"
SUPABASE_SERVICE_ROLE_KEY="YOUR_SUPABASE_SERVICE_ROLE_KEY"

# Required Security Secret (generate 64-char random hex)
GHOROA_SESSION_SECRET="REPLACE_WITH_64_CHAR_HEX"

# Optional Owner Password Override
GHOROA_OWNER_PASSWORD=""

# Optional Google Maps Platform (can also be overridden in Admin Setup tab)
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=""
GOOGLE_MAPS_API_KEY=""

# Optional App URL
APP_URL="https://your-domain.vercel.app"
`;

function sourceLabel(
  source: 'admin_panel' | 'env' | 'missing',
  lang: AdminLang
): string {
  if (source === 'admin_panel') return lang === 'bn' ? 'এডমিন প্যানেল' : 'Admin Panel';
  if (source === 'env') return lang === 'bn' ? 'Vercel Env' : 'Vercel Env';
  return lang === 'bn' ? 'সেট নেই' : 'Not Set';
}

function sourceBadgeClass(source: 'admin_panel' | 'env' | 'missing'): string {
  if (source === 'admin_panel') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  if (source === 'env') return 'bg-sky-50 text-sky-800 border-sky-200';
  return 'bg-amber-50 text-amber-900 border-amber-200';
}

export default function SetupIntegrationsTab({
  authToken,
  mapsApiKey,
  lang,
  onJumpToTab,
  onSetupChanged,
}: SetupIntegrationsTabProps) {
  const [setup, setSetup] = useState<SetupPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [browserKeyInput, setBrowserKeyInput] = useState('');
  const [serverKeyInput, setServerKeyInput] = useState('');
  const [showBrowserDraft, setShowBrowserDraft] = useState(false);
  const [showServerDraft, setShowServerDraft] = useState(false);
  const [kitchenCoords, setKitchenCoords] = useState<{ lat: number; lng: number }>({
    lat: 22.8022,
    lng: 89.534,
  });

  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err' | 'warn'; text: string } | null>(
    null
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [testBusy, setTestBusy] = useState<Record<string, boolean>>({});
  const [testResults, setTestResults] = useState<Record<string, DiagnosticResult>>({});

  const fetchSetup = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch('/api/admin/setup', {
        headers: { Authorization: `Bearer ${authToken}` },
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok) {
        setLoadError(json.error || 'Could not load setup configuration.');
        return;
      }
      const payload = json as SetupPayload;
      setSetup(payload);
      setKitchenCoords({
        lat: payload.kitchen.baseLat,
        lng: payload.kitchen.baseLng,
      });
    } catch {
      setLoadError(
        lang === 'bn'
          ? 'নেটওয়ার্ক সমস্যার কারণে সেটআপ তথ্য লোড হয়নি।'
          : 'Network error while loading setup status.'
      );
    } finally {
      setLoading(false);
    }
  }, [authToken, lang]);

  useEffect(() => {
    let cancelled = false;
    const loadInitial = async () => {
      try {
        const res = await fetch('/api/admin/setup', {
          headers: { Authorization: `Bearer ${authToken}` },
          cache: 'no-store',
        });
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setLoadError(json.error || 'Could not load setup configuration.');
          return;
        }
        const payload = json as SetupPayload;
        setSetup(payload);
        setKitchenCoords({
          lat: payload.kitchen.baseLat,
          lng: payload.kitchen.baseLng,
        });
      } catch {
        if (!cancelled) {
          setLoadError(
            lang === 'bn'
              ? 'নেটওয়ার্ক সমস্যার কারণে সেটআপ তথ্য লোড হয়নি।'
              : 'Network error while loading setup status.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [authToken, lang]);

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(id);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleSave = async (payload: Record<string, unknown>, successText?: string) => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setStatusMsg({ type: 'err', text: json.error || 'Could not save setup changes.' });
        return;
      }
      setBrowserKeyInput('');
      setServerKeyInput('');
      setStatusMsg({
        type: json.encryptionWarning ? 'warn' : 'ok',
        text: json.encryptionWarning
          ? lang === 'bn'
            ? 'সেভ হয়েছে, কিন্তু Vercel-এ GHOROA_SESSION_SECRET সেট না থাকায় cold start-এ সার্ভার key রিসেট হতে পারে।'
            : 'Saved, but GHOROA_SESSION_SECRET is missing — set it in Vercel so encrypted server keys persist across cold starts.'
          : successText ||
            (lang === 'bn' ? 'সেটআপ সফলভাবে আপডেট হয়েছে।' : 'Setup updated successfully.'),
      });
      await fetchSetup();
      onSetupChanged();
    } catch {
      setStatusMsg({
        type: 'err',
        text:
          lang === 'bn' ? 'নেটওয়ার্ক সমস্যার কারণে সেভ হয়নি।' : 'Network error while saving setup.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRunTest = async (target: 'database' | 'routes' | 'maps_config') => {
    setTestBusy((prev) => ({ ...prev, [target]: true }));
    try {
      const res = await fetch('/api/admin/setup/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ target }),
      });
      const json = await res.json();
      setTestResults((prev) => ({
        ...prev,
        [target]: {
          ok: Boolean(res.ok && json.ok),
          latencyMs: Number(json.latencyMs ?? 0),
          message: json.message || json.error || 'Diagnostic finished.',
          checkedAt: new Date().toLocaleTimeString('en-GB', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        },
      }));
    } catch {
      setTestResults((prev) => ({
        ...prev,
        [target]: {
          ok: false,
          latencyMs: 0,
          message: 'Network error while running test.',
          checkedAt: new Date().toLocaleTimeString('en-GB'),
        },
      }));
    } finally {
      setTestBusy((prev) => ({ ...prev, [target]: false }));
    }
  };

  if (loading && !setup) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 flex items-center justify-center gap-2 text-xs text-slate-600">
        <Loader2 className="w-4 h-4 animate-spin text-amber-700" />
        <span>{lang === 'bn' ? 'সেটআপ তথ্য লোড হচ্ছে…' : 'Loading Owner Setup Hub…'}</span>
      </div>
    );
  }

  if (loadError || !setup) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-2xl p-5 space-y-3 text-xs text-red-900">
        <div className="font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" />
          <span>{loadError || 'Unable to load setup data.'}</span>
        </div>
        <button
          type="button"
          onClick={() => void fetchSetup()}
          className="min-h-[38px] px-3 rounded-xl bg-white border border-red-200 font-semibold text-red-800 cursor-pointer"
        >
          {lang === 'bn' ? 'আবার চেষ্টা করুন' : 'Retry'}
        </button>
      </div>
    );
  }

  const requiredEnvItems = setup.envChecklist.filter((item) => item.required);
  const missingRequiredCount = requiredEnvItems.filter((item) => !item.configured).length;
  const groups: Array<{ id: EnvChecklistItem['group']; labelEn: string; labelBn: string }> = [
    { id: 'database', labelEn: 'Database (Supabase)', labelBn: 'ডাটাবেজ (Supabase)' },
    { id: 'security', labelEn: 'Security Secrets', labelBn: 'সিকিউরিটি সিক্রেট' },
    { id: 'maps', labelEn: 'Google Maps Platform', labelBn: 'Google Maps Platform' },
    { id: 'optional', labelEn: 'Optional Services', labelBn: 'অপশনাল সার্ভিস' },
  ];

  const effectivePreviewMapsKey = mapsApiKey;

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-700" />
            <span>{lang === 'bn' ? 'Owner সেটআপ ও API হাব' : 'Owner Setup & API Hub'}</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {lang === 'bn'
              ? 'শুধুমাত্র Owner-এর জন্য: Google Maps API key, কিচেন লোকেশন, লাইভ টেস্ট এবং Vercel env চেকলিস্ট এক জায়গায়।'
              : 'Owner-only control center for Google Maps keys, kitchen base pin, live diagnostics, and Vercel env readiness.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchSetup()}
          className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{lang === 'bn' ? 'রিফ্রেশ' : 'Refresh'}</span>
        </button>
      </div>

      {/* Status Toast */}
      {statusMsg && (
        <div
          className={`p-3 rounded-xl border text-xs font-medium flex items-start gap-2 ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : statusMsg.type === 'warn'
                ? 'bg-amber-50 border-amber-200 text-amber-950'
                : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {statusMsg.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Readiness Summary Tiles */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-1">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-slate-400" />
            <span>{lang === 'bn' ? 'ডাটাবেজ' : 'Database'}</span>
          </div>
          <div
            className={`text-sm font-bold ${
              setup.storage.reachable ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {setup.storage.mode === 'supabase' ? 'Supabase' : 'Local Fallback'}
          </div>
          <div className="text-[11px] text-slate-500 font-mono">
            {setup.storage.reachable ? `OK · ${setup.storage.latencyMs}ms` : 'Unreachable'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-1">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-slate-400" />
            <span>Maps JS Key</span>
          </div>
          <div
            className={`text-sm font-bold ${
              setup.maps.browserConfigured ? 'text-emerald-700' : 'text-amber-800'
            }`}
          >
            {sourceLabel(setup.maps.browserSource, lang)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono">
            {setup.maps.browserHint || '—'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-1">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <Route className="w-3.5 h-3.5 text-slate-400" />
            <span>Routes API Key</span>
          </div>
          <div
            className={`text-sm font-bold ${
              setup.maps.serverConfigured ? 'text-emerald-700' : 'text-amber-800'
            }`}
          >
            {sourceLabel(setup.maps.serverSource, lang)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono">
            {setup.maps.serverHint || 'Local Routing'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-1">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
            <span>{lang === 'bn' ? 'Vercel সিক্রেট' : 'Required Env'}</span>
          </div>
          <div
            className={`text-sm font-bold ${
              missingRequiredCount === 0 ? 'text-emerald-700' : 'text-amber-800'
            }`}
          >
            {missingRequiredCount === 0
              ? lang === 'bn'
                ? 'সব রেডি'
                : 'All Ready'
              : lang === 'bn'
                ? `${missingRequiredCount}টি বাকি`
                : `${missingRequiredCount} Missing`}
          </div>
          <div className="text-[11px] text-slate-500">
            {requiredEnvItems.length - missingRequiredCount}/{requiredEnvItems.length} configured
          </div>
        </div>
      </section>

      {/* Quick-Jump Launchpad to Existing Editors (Zero Duplication) */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onJumpToTab('hero_brand')}
          className="text-left p-4 rounded-2xl bg-white border border-slate-200 hover:border-amber-500 transition-colors flex items-center justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center shrink-0">
              <Palette className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900">
                {lang === 'bn'
                  ? 'ব্র্যান্ড, হেল্পলাইন ও পেমেন্ট (MFS)'
                  : 'Brand, Helpline & Payment (MFS)'}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {lang === 'bn'
                  ? 'bKash/Nagad নম্বর, অ্যাডভান্স রুল, হিরো ব্যানার ও লোগো পরিবর্তন করুন।'
                  : 'Configure bKash/Nagad numbers, advance policy, hero banners, and logo.'}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onJumpToTab('slots_zones')}
          className="text-left p-4 rounded-2xl bg-white border border-slate-200 hover:border-amber-500 transition-colors flex items-center justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900">
                {lang === 'bn'
                  ? 'ডেলিভারি জোন, কাটঅফ ও স্লট রুল'
                  : 'Delivery Zones, Cutoffs & Slots'}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {lang === 'bn'
                  ? 'এরিয়া ভিত্তিক ডেলিভারি চার্জ, ফ্রি ডেলিভারি লিমিট ও অর্ডার টাইম ঠিক করুন।'
                  : 'Manage zone delivery fees, free-delivery thresholds, and meal cutoffs.'}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
      </section>

      {/* Google Maps API Keys & Kitchen Base Coordinates */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-700" />
              <span>
                {lang === 'bn'
                  ? 'Google Maps API Key ও কিচেন লোকেশন'
                  : 'Google Maps API Keys & Kitchen Location'}
              </span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'bn'
                ? 'এখানে সেভ করলে রিবিল্ড ছাড়াই পুরো সাইটে সাথে সাথে কাজ করবে। খালি রাখলে Vercel env fallback হিসেবে ব্যবহৃত হবে।'
                : 'Overrides take effect immediately across Storefront, Track, Rider, and Admin without redeploying. Clearing falls back to Vercel env vars.'}
            </p>
          </div>
          {setup.maps.updatedAt && (
            <span className="text-[11px] text-slate-400">
              Updated by {setup.maps.updatedBy || 'Owner'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Browser Maps JS Key */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-900">
                Browser Maps JS Key
              </label>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${sourceBadgeClass(
                  setup.maps.browserSource
                )}`}
              >
                {sourceLabel(setup.maps.browserSource, lang)}
                {setup.maps.browserHint ? ` · ${setup.maps.browserHint}` : ''}
              </span>
            </div>
            <div className="relative">
              <input
                type={showBrowserDraft ? 'text' : 'password'}
                value={browserKeyInput}
                onChange={(e) => setBrowserKeyInput(e.target.value)}
                placeholder="AIzaSy... (enter new key to override)"
                autoComplete="off"
                className="w-full min-h-[44px] pl-3 pr-10 py-2 text-base sm:text-xs font-mono bg-white border border-slate-200 rounded-xl"
              />
              <button
                type="button"
                onClick={() => setShowBrowserDraft((p) => !p)}
                aria-label="Toggle draft visibility"
                className="w-9 h-9 absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                {showBrowserDraft ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                {lang === 'bn' ? 'ম্যাপ টাইল ও পিন পিকারের জন্য।' : 'Used for map tiles & pin pickers.'}
              </span>
              {setup.maps.browserSource === 'admin_panel' && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void handleSave(
                      { clearBrowserKey: true },
                      lang === 'bn'
                        ? 'Browser key override মুছে ফেলা হয়েছে।'
                        : 'Browser Maps key override cleared.'
                    )
                  }
                  className="text-[11px] font-semibold text-red-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{lang === 'bn' ? 'Clear Override' : 'Clear Override'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Server Routes API Key (Write-only encrypted) */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-900">
                Server Routes API Key (Write-Only)
              </label>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${sourceBadgeClass(
                  setup.maps.serverSource
                )}`}
              >
                {sourceLabel(setup.maps.serverSource, lang)}
                {setup.maps.serverHint ? ` · ${setup.maps.serverHint}` : ''}
              </span>
            </div>
            <div className="relative">
              <input
                type={showServerDraft ? 'text' : 'password'}
                value={serverKeyInput}
                onChange={(e) => setServerKeyInput(e.target.value)}
                placeholder="AIzaSy... (encrypted AES-256-GCM at rest)"
                autoComplete="off"
                className="w-full min-h-[44px] pl-3 pr-10 py-2 text-base sm:text-xs font-mono bg-white border border-slate-200 rounded-xl"
              />
              <button
                type="button"
                onClick={() => setShowServerDraft((p) => !p)}
                aria-label="Toggle draft visibility"
                className="w-9 h-9 absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                {showServerDraft ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                {lang === 'bn'
                  ? 'কখনো ব্রাউজারে ফেরত পাঠানো হয় না।'
                  : 'Encrypted at rest; never sent to browsers.'}
              </span>
              {setup.maps.serverSource === 'admin_panel' && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void handleSave(
                      { clearServerKey: true },
                      lang === 'bn'
                        ? 'Server Routes key override মুছে ফেলা হয়েছে।'
                        : 'Server Routes key override cleared.'
                    )
                  }
                  className="text-[11px] font-semibold text-red-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{lang === 'bn' ? 'Clear Override' : 'Clear Override'}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {!setup.maps.hasStableEncryptionKey && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              {lang === 'bn'
                ? 'Vercel-এ GHOROA_SESSION_SECRET সেট করুন যাতে এনক্রিপ্টেড সার্ভার কী সবসময় রিস্টার্টের পরও নিরাপদ থাকে।'
                : 'Set GHOROA_SESSION_SECRET (64-char hex) in Vercel so encrypted server keys remain decryptable across cold starts.'}
            </span>
          </div>
        )}

        {/* HTTP Referrer Whitelist Helper */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="text-xs font-bold text-slate-800">
            {lang === 'bn'
              ? 'Google Cloud Console-এ নিচের HTTP Referrers অ্যালাউ করুন:'
              : 'Whitelist these HTTP Referrers on your Browser Maps JS key:'}
          </div>
          <div className="flex flex-wrap gap-2">
            {setup.maps.referrerHints.map((ref) => (
              <button
                key={ref}
                type="button"
                onClick={() => void handleCopy(`ref-${ref}`, ref)}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-amber-500 text-xs font-mono text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>{ref}</span>
                {copiedKey === `ref-${ref}` ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Kitchen Base Coordinates Picker */}
        <div className="pt-2 border-t border-slate-100 space-y-2.5">
          <div className="text-xs font-bold text-slate-900">
            {lang === 'bn'
              ? 'কিচেন বেস লোকেশন (রাইডার রুটের ডিফল্ট শুরু)'
              : 'Kitchen Base Coordinates (Default Rider Route Origin)'}
          </div>
          <DeliveryPinPicker
            mapsApiKey={effectivePreviewMapsKey}
            lat={kitchenCoords.lat}
            lng={kitchenCoords.lng}
            onChange={setKitchenCoords}
            lang={lang}
          />
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              void handleSave({
                browserMapsApiKey: browserKeyInput.trim() || undefined,
                serverRoutesApiKey: serverKeyInput.trim() || undefined,
                baseLat: kitchenCoords.lat,
                baseLng: kitchenCoords.lng,
              })
            }
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{lang === 'bn' ? 'সেটআপ সেভ করুন' : 'Save Setup Changes'}</span>
          </button>
        </div>
      </section>

      {/* Live Diagnostics & Test Center */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            {lang === 'bn' ? 'লাইভ কানেকশন ডায়াগনস্টিকস' : 'Live Diagnostics & Connection Tests'}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {lang === 'bn'
              ? 'এক ক্লিকে ডাটাবেজ, Maps config এবং Google Routes API কাজ করছে কিনা চেক করুন।'
              : 'Run real server-side checks to verify storage, browser Maps key, and Routes API v2.'}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(
            [
              {
                id: 'database' as const,
                title: lang === 'bn' ? 'ডাটাবেজ টেস্ট' : 'Test Database',
                desc: 'Supabase / Local store round-trip',
                icon: Database,
              },
              {
                id: 'routes' as const,
                title: lang === 'bn' ? 'Routes API টেস্ট' : 'Test Routes API',
                desc: 'Live Khulna traffic route probe',
                icon: Route,
              },
              {
                id: 'maps_config' as const,
                title: lang === 'bn' ? 'Maps Key চেক' : 'Check Maps Key',
                desc: 'Verify resolved browser key source',
                icon: MapPin,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const busy = Boolean(testBusy[item.id]);
            const result = testResults[item.id];
            return (
              <div
                key={item.id}
                className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Icon className="w-4 h-4 text-amber-700" />
                    <span>{item.title}</span>
                  </div>
                  <p className="text-[11px] text-slate-500">{item.desc}</p>
                  {result && (
                    <div
                      className={`mt-2 p-2 rounded-lg text-[11px] leading-snug border ${
                        result.ok
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-amber-50 border-amber-200 text-amber-950'
                      }`}
                    >
                      <div className="font-semibold">
                        {result.ok ? 'PASS' : 'WARN'} · {result.latencyMs}ms ({result.checkedAt})
                      </div>
                      <div className="mt-0.5">{result.message}</div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRunTest(item.id)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>{busy ? 'Testing…' : lang === 'bn' ? 'টেস্ট চালান' : 'Run Test'}</span>
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Copyable Vercel Environment Variable Checklist */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {lang === 'bn'
                ? 'Vercel Environment Variable চেকলিস্ট'
                : 'Vercel Environment Variable Checklist'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'bn'
                ? 'নিরাপত্তার জন্য Supabase service key ও session secret এখানে সেভ না করে শুধু Vercel-এ রাখুন। নিচে শুধু স্ট্যাটাস দেখানো হচ্ছে।'
                : 'Critical root credentials stay strictly in Vercel Environment Variables. Raw secret values are never exposed here.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopy('env-template', ENV_TEMPLATE)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copiedKey === 'env-template' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span>
              {copiedKey === 'env-template'
                ? lang === 'bn'
                  ? 'কপিড!'
                  : 'Copied!'
                : lang === 'bn'
                  ? '.env টেমপ্লেট কপি'
                  : 'Copy .env Template'}
            </span>
          </button>
        </div>

        <div className="space-y-4">
          {groups.map((grp) => {
            const items = setup.envChecklist.filter((i) => i.group === grp.id);
            if (items.length === 0) return null;
            return (
              <div key={grp.id} className="space-y-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {lang === 'bn' ? grp.labelBn : grp.labelEn}
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {items.map((item) => (
                    <div
                      key={item.key}
                      className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleCopy(`env-${item.key}`, item.key)}
                            className="font-mono text-xs font-bold text-slate-900 hover:text-amber-800 inline-flex items-center gap-1 cursor-pointer break-all text-left"
                            title="Copy variable name"
                          >
                            <span>{item.key}</span>
                            {copiedKey === `env-${item.key}` ? (
                              <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                            ) : (
                              <Copy className="w-3 h-3 text-slate-400 shrink-0" />
                            )}
                          </button>
                          {item.required && (
                            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                              Required
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 leading-snug">
                          {lang === 'bn' ? item.purposeBn : item.purposeEn}
                        </p>
                        {item.noteEn && (
                          <p className="text-[10px] text-slate-500">{item.noteEn}</p>
                        )}
                      </div>

                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                          item.configured
                            ? 'bg-emerald-100 text-emerald-800'
                            : item.required
                              ? 'bg-red-100 text-red-800'
                              : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {item.configured
                          ? 'Set'
                          : item.required
                            ? 'Missing'
                            : 'Optional'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
