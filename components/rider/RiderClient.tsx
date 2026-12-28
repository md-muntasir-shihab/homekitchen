'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Bike,
  Car,
  CheckCircle2,
  Clock,
  Crosshair,
  Globe,
  History,
  ListChecks,
  Loader2,
  LogOut,
  MapPin,
  Navigation,
  Phone,
  Radio,
  RefreshCw,
  RotateCcw,
  Route,
  StickyNote,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { banglaToEnglishDigits, formatTaka, parseBanglaInt } from '@/lib/numerals';
import { getLocalDateStr } from '@/lib/admin-i18n';
import { useLiveSync } from '@/hooks/useLiveSync';
import {
  DELIVERY_RETURN_REASONS,
  type OrderRecord,
  type RiderAccount,
  type RiderActivityLog,
  type RiderSettlementRecord,
} from '@/lib/types';
import CopyableText from '@/components/ui/CopyableText';
import MapsQuotaBanner, { emitGmpQuotaExceeded } from '@/components/maps/MapsQuotaBanner';
import RiderRouteMap, { type RiderMapStop } from '@/components/maps/RiderRouteMap';

interface RiderDashboardData {
  rider: Omit<RiderAccount, 'passwordHash'>;
  brand: {
    brandName: string;
    brandNameEn: string;
    helpline: string;
    accentColor: string;
    baseLat: number;
    baseLng: number;
  };
  orders: OrderRecord[];
  activityLogs?: RiderActivityLog[];
  settlements?: RiderSettlementRecord[];
  summary: {
    activeCount: number;
    deliveredCount: number;
    returnedCount?: number;
    totalCodCollected: number;
    riderCommissionEarned: number;
    netCashToHandOver: number;
  };
  serverTimeIso?: string;
}

interface OptimizedStopMetric {
  orderId: string;
  serial: number;
  legDistanceMeters: number;
  legDurationSeconds: number;
  cumulativeDurationSeconds: number;
}

interface RouteOptimizationPayload {
  orderedStops: OptimizedStopMetric[];
  totalDistanceMeters: number;
  totalDurationSeconds: number;
  encodedPolyline: string;
  travelModeUsed: 'TWO_WHEELER' | 'DRIVE' | 'BICYCLE';
  origin: {
    lat: number;
    lng: number;
    source: 'gps' | 'kitchen';
  };
}

type RiderTab = 'stops' | 'route' | 'history';
type DatePreset = 'today' | 'yesterday' | 'last7' | 'all';

function formatDistance(meters: number): string {
  if (!meters || meters <= 0) return '0 m';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '1 min';
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

function toDayKey(date: Date): string {
  return getLocalDateStr(date.toISOString());
}

function matchesDatePreset(iso: string, preset: DatePreset, nowMs: number): boolean {
  if (preset === 'all') return true;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return false;
  const nowDate = new Date(nowMs);
  const todayKey = toDayKey(nowDate);
  const itemKey = toDayKey(dt);
  if (preset === 'today') return itemKey === todayKey;
  if (preset === 'yesterday') {
    const yest = new Date(nowMs - 86400_000);
    return itemKey === toDayKey(yest);
  }
  const sevenAgo = nowMs - 7 * 86400_000;
  return dt.getTime() >= sevenAgo;
}

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function activityBadgeStyle(action: RiderActivityLog['action']): string {
  switch (action) {
    case 'delivered':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'returned':
    case 'unreachable':
    case 'cancelled':
      return 'bg-red-50 text-red-800 border-red-200';
    case 'settled':
      return 'bg-indigo-50 text-indigo-800 border-indigo-200';
    default:
      return 'bg-amber-50 text-amber-900 border-amber-200';
  }
}

export default function RiderClient({ mapsApiKey }: { mapsApiKey: string }) {
  // Keep Bearer token strictly in React memory (never persisted to localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [data, setData] = useState<RiderDashboardData | null>(null);

  const [username, setUsername] = useState('rider1');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [lang, setLang] = useState<'en' | 'bn'>('bn');
  const [activeTab, setActiveTab] = useState<RiderTab>('stops');
  const [datePreset, setDatePreset] = useState<DatePreset>('today');
  const [nowMs] = useState<number>(() => Date.now());

  const [cashInputs, setCashInputs] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Delivery Problem / Return Bottom Sheet state
  const [returnTarget, setReturnTarget] = useState<OrderRecord | null>(null);
  const [returnReason, setReturnReason] = useState<string>(DELIVERY_RETURN_REASONS[0].labelEn);
  const [returnNote, setReturnNote] = useState('');
  const [returnActionType, setReturnActionType] = useState<'mark_returned' | 'mark_unreachable'>('mark_returned');

  // Explicit Live GPS Sharing state
  const [sharingLiveGps, setSharingLiveGps] = useState(false);
  const [gpsUpdating, setGpsUpdating] = useState(false);
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);
  const [lastGpsSyncIso, setLastGpsSyncIso] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const lastLocationPostRef = useRef<number>(0);

  // Google Maps Routes API Optimization state
  const [travelMode, setTravelMode] = useState<'TWO_WHEELER' | 'BICYCLE' | 'DRIVE'>('TWO_WHEELER');
  const [riderGps, setRiderGps] = useState<{ lat: number; lng: number } | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [routeData, setRouteData] = useState<RouteOptimizationPayload | null>(null);
  const [optimizingRoute, setOptimizingRoute] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const lastRouteKeyRef = useRef<string>('');

  const fetchOrders = useCallback(async (authToken: string) => {
    try {
      const res = await fetch('/api/rider/orders', {
        headers: { Authorization: `Bearer ${authToken}` },
        cache: 'no-store',
      });
      if (res.status === 401) {
        setToken(null);
        setData(null);
        return;
      }
      if (res.ok) {
        const next: RiderDashboardData = await res.json();
        setData(next);
        if (next.rider.liveLocation?.updatedAt) {
          setLastGpsSyncIso(next.rider.liveLocation.updatedAt);
        }
      }
    } catch {
      // Ignore transient errors
    }
  }, []);

  const postRiderLocation = useCallback(
    async (
      authToken: string,
      payload: { sharing: boolean; lat?: number; lng?: number; accuracy?: number }
    ) => {
      setGpsUpdating(true);
      try {
        const res = await fetch('/api/rider/location', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(payload),
        });
        if (res.status === 401) {
          setSharingLiveGps(false);
          setToken(null);
          setData(null);
          setRouteData(null);
          return;
        }
        if (res.ok) {
          const json = await res.json();
          if (json.liveLocation?.updatedAt) {
            setLastGpsSyncIso(json.liveLocation.updatedAt);
          }
          setData((prev) =>
            prev
              ? { ...prev, rider: { ...prev.rider, liveLocation: json.liveLocation } }
              : prev
          );
          if (payload.sharing) {
            setGpsStatusMsg('Live GPS shared with customers on active deliveries.');
          } else {
            setGpsStatusMsg('Live GPS sharing paused.');
          }
        }
      } catch {
        setGpsStatusMsg('Could not sync live GPS — check network connection.');
      } finally {
        setGpsUpdating(false);
      }
    },
    []
  );

  // Explicit watchPosition lifecycle when Rider toggles Live GPS Sharing ON
  useEffect(() => {
    if (!token || !sharingLiveGps) {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return;
    }

    const pushCoords = (pos: GeolocationPosition, force = false) => {
      const now = Date.now();
      if (!force && now - lastLocationPostRef.current < 10_000) return;
      lastLocationPostRef.current = now;
      const lat = Number(pos.coords.latitude.toFixed(6));
      const lng = Number(pos.coords.longitude.toFixed(6));
      setRiderGps({ lat, lng });
      void postRiderLocation(token, {
        sharing: true,
        lat,
        lng,
        accuracy: pos.coords.accuracy,
      });
    };

    navigator.geolocation.getCurrentPosition(
      (pos) => pushCoords(pos, true),
      () => {
        setGpsStatusMsg('GPS permission denied — tap "Update Location" to share manually.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => pushCoords(pos, false),
      () => {
        setGpsStatusMsg('Waiting for GPS signal…');
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 }
    );

    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [token, sharingLiveGps, postRiderLocation]);

  const handleToggleLiveGps = () => {
    if (!token) return;
    if (sharingLiveGps) {
      setSharingLiveGps(false);
      void postRiderLocation(token, { sharing: false });
    } else {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGpsStatusMsg('Browser GPS unavailable — tap "Ping GPS" to share manually.');
      }
      lastLocationPostRef.current = 0;
      setSharingLiveGps(true);
    }
  };

  const handleManualGpsPing = () => {
    if (!token) return;
    setGpsStatusMsg(null);
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      setGpsUpdating(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = Number(pos.coords.latitude.toFixed(6));
          const lng = Number(pos.coords.longitude.toFixed(6));
          setRiderGps({ lat, lng });
          setSharingLiveGps(true);
          void postRiderLocation(token, {
            sharing: true,
            lat,
            lng,
            accuracy: pos.coords.accuracy,
          });
        },
        () => {
          // Graceful fallback to last known rider GPS or kitchen base if browser blocks geolocation
          const fallbackLat = riderGps?.lat ?? data?.rider.liveLocation?.lat ?? data?.brand.baseLat ?? 22.8022;
          const fallbackLng = riderGps?.lng ?? data?.rider.liveLocation?.lng ?? data?.brand.baseLng ?? 89.534;
          setSharingLiveGps(true);
          void postRiderLocation(token, {
            sharing: true,
            lat: fallbackLat,
            lng: fallbackLng,
          });
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    }
  };

  const activeOrders = useMemo(() => {
    if (!data) return [];
    return data.orders.filter(
      (o) => o.orderStatus === 'out_for_delivery' || o.orderStatus === 'packed'
    );
  }, [data]);

  const filteredCompletedOrders = useMemo(() => {
    if (!data) return [];
    return data.orders.filter(
      (o) =>
        o.orderStatus !== 'out_for_delivery' &&
        o.orderStatus !== 'packed' &&
        matchesDatePreset(o.deliveredAt || o.returnedAt || o.placedAt, datePreset, nowMs)
    );
  }, [data, datePreset, nowMs]);

  const filteredActivityLogs = useMemo(() => {
    const logs = data?.activityLogs || [];
    return logs.filter((l) => matchesDatePreset(l.createdAt, datePreset, nowMs));
  }, [data?.activityLogs, datePreset, nowMs]);

  const filteredSettlements = useMemo(() => {
    const items = data?.settlements || [];
    return items.filter((s) => matchesDatePreset(s.settledAt, datePreset, nowMs));
  }, [data?.settlements, datePreset, nowMs]);

  const activeOrderSignature = activeOrders
    .map((o) => `${o.id}:${o.lat.toFixed(5)},${o.lng.toFixed(5)}`)
    .join('|');

  const originLat = riderGps?.lat ?? data?.brand.baseLat ?? 22.8022;
  const originLng = riderGps?.lng ?? data?.brand.baseLng ?? 89.534;
  const originSource: 'gps' | 'kitchen' = riderGps ? 'gps' : 'kitchen';

  const requestRouteOptimization = useCallback(
    async (
      authToken: string,
      oLat: number,
      oLng: number,
      mode: 'TWO_WHEELER' | 'BICYCLE' | 'DRIVE',
      force = false
    ) => {
      const key = `${activeOrderSignature}::${oLat.toFixed(4)},${oLng.toFixed(4)}::${mode}`;
      if (!force && lastRouteKeyRef.current === key) return;
      lastRouteKeyRef.current = key;

      setOptimizingRoute(true);
      setRouteError(null);

      try {
        const res = await fetch('/api/rider/optimize-route', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            originLat: oLat,
            originLng: oLng,
            travelMode: mode,
          }),
        });

        const json = await res.json();
        if (res.status === 429 || json?.quotaExceeded) {
          emitGmpQuotaExceeded();
          setRouteError(
            'Google Maps route quota reached. You can still follow individual stop pins below.'
          );
          return;
        }
        if (!res.ok) {
          setRouteError(json.error || 'Could not calculate optimized route right now.');
          return;
        }
        setRouteData(json as RouteOptimizationPayload);
      } catch {
        setRouteError('Network error while optimizing delivery sequence.');
      } finally {
        setOptimizingRoute(false);
      }
    },
    [activeOrderSignature]
  );

  // Auto-optimize route when active orders, origin, or travel mode change
  useEffect(() => {
    if (!token || !activeOrderSignature) return;
    const key = `${activeOrderSignature}::${originLat.toFixed(4)},${originLng.toFixed(4)}::${travelMode}`;
    if (lastRouteKeyRef.current === key) return;
    lastRouteKeyRef.current = key;

    const controller = new AbortController();
    let cancelled = false;

    const run = async () => {
      try {
        const res = await fetch('/api/rider/optimize-route', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ originLat, originLng, travelMode }),
          signal: controller.signal,
        });
        const json = await res.json();
        if (cancelled) return;
        if (res.status === 429 || json?.quotaExceeded) {
          emitGmpQuotaExceeded();
          setRouteError(
            'Google Maps route quota reached. You can still follow individual stop pins below.'
          );
          return;
        }
        if (!res.ok) {
          setRouteError(json.error || 'Could not calculate optimized route right now.');
          return;
        }
        setRouteError(null);
        setRouteData(json as RouteOptimizationPayload);
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) return;
        setRouteError('Network error while optimizing delivery sequence.');
      }
    };

    void run();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [token, activeOrderSignature, originLat, originLng, travelMode]);

  const handleLiveRiderSync = useCallback(() => {
    if (token) void fetchOrders(token);
  }, [token, fetchOrders]);

  useLiveSync({
    enabled: Boolean(token),
    onUpdate: handleLiveRiderSync,
    pollIntervalMs: 15_000,
  });

  const handleUseMyGps = () => {
    setRouteError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setRouteError('GPS geolocation is not supported on this device.');
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingGps(false);
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        setRiderGps({ lat: nextLat, lng: nextLng });
        if (token && activeOrders.length > 0) {
          void requestRouteOptimization(token, nextLat, nextLng, travelMode, true);
        }
      },
      () => {
        setLocatingGps(false);
        setRouteError('Location permission denied — optimizing from Kitchen Base instead.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const orderedActiveEntries = useMemo(() => {
    const metricsById: Record<string, OptimizedStopMetric> = {};
    if (routeData?.orderedStops) {
      for (const s of routeData.orderedStops) {
        metricsById[s.orderId] = s;
      }
    }

    const withMetrics = activeOrders.map((order, idx) => {
      const m = metricsById[order.id];
      return {
        order,
        serial: m?.serial ?? idx + 1,
        legDistanceMeters: m?.legDistanceMeters,
        legDurationSeconds: m?.legDurationSeconds,
        cumulativeDurationSeconds: m?.cumulativeDurationSeconds,
      };
    });

    return withMetrics.sort((a, b) => a.serial - b.serial);
  }, [activeOrders, routeData]);

  const mapStops = useMemo<RiderMapStop[]>(
    () =>
      orderedActiveEntries.map((entry) => ({
        orderId: entry.order.id,
        serial: entry.serial,
        boxToken: entry.order.boxToken,
        customerName: entry.order.customerName,
        messAddress: entry.order.messAddress,
        deliveryNote: entry.order.deliveryNote || entry.order.kitchenNote || '',
        codDue: entry.order.codDue,
        lat: entry.order.lat,
        lng: entry.order.lng,
        legDistanceMeters: entry.legDistanceMeters,
        legDurationSeconds: entry.legDurationSeconds,
      })),
    [orderedActiveEntries]
  );

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      const res = await fetch('/api/rider/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const json = await res.json();
      if (!res.ok) {
        setLoginError(json.error || 'Unable to sign in.');
        return;
      }
      lastRouteKeyRef.current = '';
      setRouteData(null);
      setToken(json.token);
      setPassword('');
      void fetchOrders(json.token);
    } catch {
      setLoginError('Network error. Please retry.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    const activeToken = token;
    setSharingLiveGps(false);
    setToken(null);
    setData(null);
    setRouteData(null);
    if (!activeToken) return;
    try {
      await fetch('/api/rider/auth', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${activeToken}` },
      });
    } catch {
      // Always clear local session even if request fails
    }
  };

  const handleMarkDelivered = async (order: OrderRecord) => {
    if (!token) return;
    setBusyId(order.id);
    setMessage(null);
    try {
      const cashVal = parseBanglaInt(cashInputs[order.id] ?? order.codDue, order.codDue);
      const res = await fetch('/api/rider/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          orderId: order.id,
          action: 'mark_delivered',
          cashCollected: cashVal,
        }),
      });
      if (res.status === 401) {
        setSharingLiveGps(false);
        setToken(null);
        setData(null);
        setRouteData(null);
        return;
      }
      if (res.ok) {
        setMessage(`${order.boxToken} marked delivered (Cash ${formatTaka(cashVal)}).`);
        lastRouteKeyRef.current = '';
        await fetchOrders(token);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !returnTarget) return;
    setBusyId(returnTarget.id);
    setMessage(null);
    try {
      const res = await fetch('/api/rider/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          orderId: returnTarget.id,
          action: returnActionType,
          reason: returnReason,
          note: returnNote.trim(),
        }),
      });
      if (res.status === 401) {
        setSharingLiveGps(false);
        setToken(null);
        setData(null);
        setRouteData(null);
        return;
      }
      if (res.ok) {
        setMessage(
          `${returnTarget.boxToken} marked ${
            returnActionType === 'mark_returned' ? 'Returned' : 'Unreachable'
          } — Admin & customer history updated.`
        );
        setReturnTarget(null);
        setReturnNote('');
        lastRouteKeyRef.current = '';
        await fetchOrders(token);
      }
    } finally {
      setBusyId(null);
    }
  };

  const isLiveSharingActive = sharingLiveGps || Boolean(data?.rider.liveLocation?.sharing);

  if (!token) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6 shadow-xs">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-800">
              <Truck className="w-4 h-4" />
              <span>Mobile Rider App</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 font-bn">ঘরোয়া Rider Portal</h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              Follow your optimized Google Maps delivery sequence, share live GPS with customers,
              log delivery returns with reasons, and track your pay & shift settlements.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Rider Username
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full min-h-[46px] px-3.5 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter rider password"
                className="w-full min-h-[46px] px-3.5 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
              />
            </div>
            {loginError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                {loginError}
              </div>
            )}
            <button
              type="submit"
              disabled={loggingIn}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {loggingIn ? 'Signing in…' : 'Open Rider App'}
            </button>
          </form>

          <div className="pt-4 border-t border-slate-100 space-y-2.5 text-xs text-slate-500">
            <div className="font-semibold text-slate-700">Quick demo riders (pass: 1234):</div>
            <div className="flex gap-2">
              {(['rider1', 'rider2'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => {
                    setUsername(u);
                    setPassword('1234');
                  }}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 font-mono text-slate-800 font-semibold cursor-pointer"
                >
                  {u}
                </button>
              ))}
            </div>
            <div className="pt-2 flex justify-between">
              <Link href="/" className="text-amber-800 hover:underline font-medium">
                ← Storefront
              </Link>
              <Link href="/admin" className="text-slate-600 hover:underline">
                Admin Panel →
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F7F5] pb-24 md:pb-12">
      <MapsQuotaBanner />

      {/* Compact 56px Translucent Mobile App Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/90 h-14 px-3.5 sm:px-6 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-slate-900 truncate">
              {data?.rider.name || 'Rider'}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 shrink-0 ${
                isLiveSharingActive
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              <Radio className="w-2.5 h-2.5" />
              <span>{isLiveSharingActive ? 'GPS LIVE' : 'GPS OFF'}</span>
            </span>
          </div>
          <div className="text-[11px] text-slate-500 truncate">
            Zones {data?.rider.assignedZoneCodes.join(', ') || '—'} ·{' '}
            {formatTaka(data?.rider.commissionPerDelivery ?? 0)}/del
          </div>
        </div>

        {/* Desktop inline tab switcher */}
        <nav className="hidden md:flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
          {(
            [
              {
                id: 'stops',
                label:
                  lang === 'bn'
                    ? `স্টপ (${orderedActiveEntries.length})`
                    : `Stops (${orderedActiveEntries.length})`,
                icon: ListChecks,
              },
              { id: 'route', label: lang === 'bn' ? 'রুট ম্যাপ' : 'Route Map', icon: Route },
              { id: 'history', label: lang === 'bn' ? 'হিসাব ও হিস্ট্রি' : 'History & Pay', icon: History },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setLang((prev) => (prev === 'bn' ? 'en' : 'bn'))}
            aria-label="Toggle language"
            className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 flex items-center gap-1 text-[11px] font-bold text-slate-700 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-amber-700" />
            <span>{lang === 'bn' ? 'EN' : 'বাং'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              lastRouteKeyRef.current = '';
              void fetchOrders(token);
            }}
            aria-label="Refresh deliveries"
            className="w-10 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-700 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            aria-label="Sign out"
            className="w-10 h-10 rounded-xl border border-slate-200 bg-white hover:bg-red-50 flex items-center justify-center text-slate-600 hover:text-red-600 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-3.5 sm:px-6 py-4 space-y-4">
        {/* Compact Shift KPI Strip */}
        {data && (
          <section className="grid grid-cols-3 gap-2">
            <div className="bg-white border border-slate-200/90 rounded-2xl p-3">
              <div className="text-[11px] font-medium text-slate-500">
                {lang === 'bn' ? 'বাকি স্টপ' : 'Stops Left'}
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {data.summary.activeCount}
                <span className="text-xs font-normal text-slate-400">
                  {' '}
                  / {data.summary.deliveredCount} {lang === 'bn' ? 'শেষ' : 'done'}
                </span>
              </div>
            </div>
            <div className="bg-white border border-slate-200/90 rounded-2xl p-3">
              <div className="text-[11px] font-medium text-slate-500">
                {lang === 'bn' ? 'আমার আয়' : 'My Earnings'}
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                {formatTaka(data.summary.riderCommissionEarned, lang)}
              </div>
            </div>
            <div className="bg-white border border-slate-200/90 rounded-2xl p-3">
              <div className="text-[11px] font-medium text-slate-500">
                {lang === 'bn' ? 'ক্যাশ জমা' : 'Cash Handover'}
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-amber-800 mt-0.5">
                {formatTaka(data.summary.netCashToHandOver, lang)}
              </div>
            </div>
          </section>
        )}

        {/* Explicit Live GPS Sharing Control Card (visible on Stops & Route tabs) */}
        {activeTab !== 'history' && (
          <section
            className={`rounded-2xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              isLiveSharingActive
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  isLiveSharingActive
                    ? 'bg-emerald-700 text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                <Radio className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900">
                  {isLiveSharingActive
                    ? lang === 'bn'
                      ? 'লাইভ GPS চালু আছে'
                      : 'Live GPS Sharing Active'
                    : lang === 'bn'
                      ? 'কাস্টমারের সাথে লাইভ GPS শেয়ার করুন'
                      : 'Share Live GPS with Customers'}
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {gpsStatusMsg ||
                    (isLiveSharingActive
                      ? lang === 'bn'
                        ? `চলমান অর্ডারের কাস্টমাররা আপনার অবস্থান লাইভ দেখছেন${
                            lastGpsSyncIso ? ` · আপডেট ${formatShortTime(lastGpsSyncIso)}` : ''
                          }।`
                        : `Customers on active stops can track you live${
                            lastGpsSyncIso ? ` · Updated ${formatShortTime(lastGpsSyncIso)}` : ''
                          }.`
                      : lang === 'bn'
                        ? 'ডেলিভারির সময় চালু রাখুন যাতে কাস্টমার ম্যাপে আপনার অবস্থান দেখতে পান।'
                        : 'Turn ON while delivering so customers see your live pin on their tracker map.')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={gpsUpdating}
                onClick={handleManualGpsPing}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {gpsUpdating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Crosshair className="w-3.5 h-3.5 text-amber-700" />
                )}
                <span>{lang === 'bn' ? 'লোকেশন পিং' : 'Ping GPS'}</span>
              </button>
              <button
                type="button"
                disabled={gpsUpdating}
                onClick={handleToggleLiveGps}
                className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                  isLiveSharingActive
                    ? 'bg-slate-900 hover:bg-slate-800 text-white'
                    : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                }`}
              >
                <span>
                  {isLiveSharingActive
                    ? lang === 'bn'
                      ? 'GPS বিরতি'
                      : 'Pause GPS'
                    : lang === 'bn'
                      ? 'GPS চালু করুন'
                      : 'Start Live GPS'}
                </span>
              </button>
            </div>
          </section>
        )}

        {message && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2">
            <span>{message}</span>
            <button
              type="button"
              onClick={() => setMessage(null)}
              className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* TAB 1: ROUTE MAP & OPTIMIZATION */}
        {activeTab === 'route' && (
          <section className="space-y-3">
            {activeOrders.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
                No active delivery stops on your route right now.
              </div>
            ) : (
              <>
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 font-bn">
                        <Route className="w-4 h-4 text-amber-700" />
                        <span>দ্রুততম ডেলিভারি রুট সিরিয়াল (Fastest Route)</span>
                      </h2>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Origin:{' '}
                        <span className="font-semibold text-slate-700">
                          {originSource === 'gps' ? 'My Live GPS' : 'Kitchen Base (KU Gate)'}
                        </span>
                        {routeData && (
                          <>
                            {' · '}
                            <span className="font-mono font-semibold text-amber-800">
                              {formatDistance(routeData.totalDistanceMeters)}
                            </span>
                            {' · '}
                            <span className="font-mono font-semibold text-slate-800">
                              ~{formatDuration(routeData.totalDurationSeconds)}
                            </span>
                          </>
                        )}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleUseMyGps}
                      disabled={locatingGps || optimizingRoute}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 font-bn"
                    >
                      {locatingGps || optimizingRoute ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Crosshair className="w-3.5 h-3.5" />
                      )}
                      <span>আমার লোকেশন থেকে সাজান</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          { id: 'TWO_WHEELER', label: 'Bike', icon: Bike },
                          { id: 'BICYCLE', label: 'Cycle', icon: Bike },
                          { id: 'DRIVE', label: 'Car', icon: Car },
                        ] as const
                      ).map((m) => {
                        const Icon = m.icon;
                        const active = travelMode === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setTravelMode(m.id)}
                            className={`min-h-[36px] px-3 py-1 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                              active
                                ? 'bg-amber-700 border-amber-700 text-white'
                                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{m.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      disabled={optimizingRoute}
                      onClick={() =>
                        void requestRouteOptimization(token, originLat, originLng, travelMode, true)
                      }
                      className="min-h-[36px] px-2.5 text-xs font-semibold text-amber-800 hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${optimizingRoute ? 'animate-spin' : ''}`} />
                      <span>Recalculate</span>
                    </button>
                  </div>

                  {routeError && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                      {routeError}
                    </div>
                  )}
                </div>

                <RiderRouteMap
                  mapsApiKey={mapsApiKey}
                  origin={{
                    lat: originLat,
                    lng: originLng,
                    label: originSource === 'gps' ? 'My Location' : 'Kitchen',
                  }}
                  stops={mapStops}
                  encodedPolyline={routeData?.encodedPolyline ?? ''}
                  selectedOrderId={selectedOrderId}
                  onSelectOrder={setSelectedOrderId}
                />

                {/* Quick stop list jump buttons under map */}
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">
                      Tap a Stop to Complete Delivery
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('stops')}
                      className="text-xs font-semibold text-amber-800 hover:underline cursor-pointer"
                    >
                      Open All Stops →
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {orderedActiveEntries.map((entry) => (
                      <button
                        key={entry.order.id}
                        type="button"
                        onClick={() => {
                          setSelectedOrderId(entry.order.id);
                          setActiveTab('stops');
                        }}
                        className="w-full min-h-[46px] px-3 py-2 rounded-xl border border-slate-200 hover:border-amber-500 bg-slate-50/70 flex items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-amber-700 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                            #{entry.serial}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {entry.order.boxToken} · {entry.order.customerName}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {entry.order.messAddress}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-mono font-bold text-slate-900 shrink-0">
                          {formatTaka(entry.order.codDue)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </section>
        )}

        {/* TAB 2: ACTIVE DELIVERY STOPS */}
        {activeTab === 'stops' && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 font-bn">
                ডেলিভারি সিরিয়াল ({orderedActiveEntries.length}টি বাকি)
              </h2>
              {orderedActiveEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('route')}
                  className="text-xs font-semibold text-amber-800 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Route className="w-3.5 h-3.5" />
                  <span>View Route Map</span>
                </button>
              )}
            </div>

            {orderedActiveEntries.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
                <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
                <p className="text-sm font-bold text-slate-900">All assigned stops completed!</p>
                <p className="text-xs text-slate-500">
                  Check your History & Pay tab to review today’s deliveries and settlement logs.
                </p>
              </div>
            ) : (
              orderedActiveEntries.map((entry) => {
                const { order: ord, serial, legDistanceMeters, legDurationSeconds } = entry;
                const isSelected = selectedOrderId === ord.id;
                const navHref = `https://www.google.com/maps/dir/?api=1&destination=${ord.lat},${ord.lng}&travelmode=${
                  travelMode === 'BICYCLE' ? 'bicycling' : 'driving'
                }`;
                const noteText = ord.deliveryNote || ord.kitchenNote;

                return (
                  <article
                    key={ord.id}
                    onClick={() => setSelectedOrderId(ord.id)}
                    className={`bg-white border rounded-2xl p-4 space-y-3 shadow-2xs transition-colors ${
                      isSelected
                        ? 'border-amber-600 ring-2 ring-amber-600/15'
                        : 'border-slate-200/90'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-amber-700 text-white font-mono font-bold text-sm flex items-center justify-center shrink-0">
                          #{serial}
                        </div>

                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <CopyableText
                              text={ord.boxToken}
                              className="text-sm font-bold font-mono text-slate-900 bg-slate-100 px-2 py-0.5 rounded-lg"
                            />
                            <span className="text-sm font-bold text-slate-900 truncate">
                              {ord.customerName}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                            <CopyableText
                              text={ord.customerPhone}
                              className="font-mono text-xs text-slate-700 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-md"
                            />
                            {legDistanceMeters !== undefined && (
                              <span className="text-[11px] font-mono tabular-nums bg-amber-50 text-amber-900 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                                <Clock className="w-3 h-3 text-amber-700" />
                                {formatDistance(legDistanceMeters)} ·{' '}
                                {formatDuration(legDurationSeconds ?? 0)}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600">
                            <span className="font-semibold text-slate-800">{ord.zoneName}</span> ·{' '}
                            {ord.messAddress}
                            {ord.floorRoom ? ` (${ord.floorRoom})` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          COD Due
                        </div>
                        <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                          {formatTaka(ord.codDue)}
                        </div>
                      </div>
                    </div>

                    {noteText && (
                      <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2 font-bn">
                        <StickyNote className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-bold">ডেলিভারি নোটস: </span>
                          <span>{noteText}</span>
                        </div>
                      </div>
                    )}

                    {/* Items Summary */}
                    <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2 text-xs space-y-1">
                      {ord.items.map((it, idx) => (
                        <div key={idx} className="flex justify-between gap-2">
                          <span className="font-medium text-slate-800 font-bn">
                            {it.menuItemNameBn || it.menuItemNameEn} ({it.pieceLabelBn || it.pieceLabelEn})
                            {it.quantity > 1 ? ` × ${it.quantity}` : ''}
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {formatTaka(it.lineTotal)}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Call & Turn-by-Turn Navigation */}
                    <div className="grid grid-cols-2 gap-2">
                      <a
                        href={`tel:${ord.customerPhone}`}
                        onClick={(e) => e.stopPropagation()}
                        className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-900 flex items-center justify-center gap-1.5"
                      >
                        <Phone className="w-4 h-4 text-emerald-700" />
                        <span>Call Customer</span>
                      </a>
                      <a
                        href={navHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="min-h-[44px] px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-xs font-semibold text-amber-950 flex items-center justify-center gap-1.5"
                      >
                        <Navigation className="w-4 h-4 text-amber-700" />
                        <span>Navigate #{serial}</span>
                      </a>
                    </div>

                    {/* COD + Deliver + Problem/Return Row */}
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row gap-2"
                    >
                      <div className="flex items-center gap-2 sm:w-auto">
                        <label className="text-[11px] font-semibold text-slate-500 sm:hidden shrink-0">
                          Cash (৳):
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={cashInputs[ord.id] ?? String(ord.codDue)}
                          onChange={(e) =>
                            setCashInputs({
                              ...cashInputs,
                              [ord.id]: banglaToEnglishDigits(e.target.value),
                            })
                          }
                          aria-label="Cash collected"
                          className="flex-1 sm:w-28 min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono tabular-nums border border-slate-200 rounded-xl"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => void handleMarkDelivered(ord)}
                        className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Mark Delivered</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => {
                          setReturnTarget(ord);
                          setReturnReason(DELIVERY_RETURN_REASONS[0].labelEn);
                          setReturnNote('');
                          setReturnActionType('mark_returned');
                        }}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl border border-red-200 bg-red-50/70 text-red-700 hover:bg-red-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>Problem / Return</span>
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </section>
        )}

        {/* TAB 3: HISTORY & PAY (Default: Today) */}
        {activeTab === 'history' && data && (
          <section className="space-y-4">
            {/* Date Filter Chips (Default: Today) */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {(
                [
                  { id: 'today', label: 'Today' },
                  { id: 'yesterday', label: 'Yesterday' },
                  { id: 'last7', label: 'Last 7 Days' },
                  { id: 'all', label: 'All History' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setDatePreset(p.id)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    datePreset === p.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Pay Rate & Shift Breakdown */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-amber-700" />
                  <span>My Pay Rate & Shift Summary</span>
                </h2>
                <span className="text-xs font-mono font-bold text-emerald-700">
                  {formatTaka(data.rider.commissionPerDelivery)} / delivery
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="text-slate-500">Shift Bonus</div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5">
                    {formatTaka(data.rider.shiftBonus)}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="text-slate-500">Total COD Held</div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5">
                    {formatTaka(data.summary.totalCodCollected)}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
                  <div className="text-emerald-800">Commission Earned</div>
                  <div className="font-mono font-bold text-emerald-900 mt-0.5">
                    {formatTaka(data.summary.riderCommissionEarned)}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-red-50/70 border border-red-200/80">
                  <div className="text-red-800">Returned / Issues</div>
                  <div className="font-mono font-bold text-red-900 mt-0.5">
                    {data.summary.returnedCount ?? 0}
                  </div>
                </div>
              </div>
            </div>

            {/* Delivery Activity Log (Every Deliver, Return, Issue, Settle Event) */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Delivery & Return Activity ({filteredActivityLogs.length})
              </h3>

              {filteredActivityLogs.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  No delivery activity recorded for this period.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {filteredActivityLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-3 rounded-xl border border-slate-200/90 bg-slate-50/50 space-y-1.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${activityBadgeStyle(
                              log.action
                            )}`}
                          >
                            {log.action.replace(/_/g, ' ')}
                          </span>
                          {log.boxToken && (
                            <span className="font-mono font-bold text-slate-900">{log.boxToken}</span>
                          )}
                          {log.customerName && (
                            <span className="font-semibold text-slate-800">{log.customerName}</span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400">
                          {formatShortTime(log.createdAt)}
                        </span>
                      </div>

                      {(log.zoneName || log.messAddress) && (
                        <div className="text-[11px] text-slate-600 flex items-center gap-1">
                          <MapPin className="w-3 h-3 shrink-0 text-slate-400" />
                          <span className="truncate">
                            {[log.zoneName, log.messAddress].filter(Boolean).join(' · ')}
                          </span>
                        </div>
                      )}

                      {(log.reason || log.note) && (
                        <div className="p-2 rounded-lg bg-red-50 border border-red-200/80 text-[11px] text-red-900">
                          {log.reason && <div className="font-bold">Reason: {log.reason}</div>}
                          {log.note && <div className="mt-0.5">Note: {log.note}</div>}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-600">
                        {typeof log.codCollected === 'number' && (
                          <span>COD: {formatTaka(log.codCollected)}</span>
                        )}
                        {typeof log.earningsImpact === 'number' && log.earningsImpact > 0 && (
                          <span className="text-emerald-700 font-semibold">
                            +{formatTaka(log.earningsImpact)} earned
                          </span>
                        )}
                        {log.paymentMethod && (
                          <span className="uppercase font-semibold text-indigo-700">
                            Paid via {log.paymentMethod}
                            {log.paymentTrxId ? ` · ${log.paymentTrxId}` : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Completed / Returned Orders Snapshot */}
            {filteredCompletedOrders.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Completed & Returned Orders ({filteredCompletedOrders.length})
                </h3>
                {filteredCompletedOrders.map((ord) => {
                  const isIssue = ord.orderStatus === 'returned' || ord.orderStatus === 'unreachable';
                  return (
                    <div
                      key={ord.id}
                      className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                        isIssue
                          ? 'bg-red-50/50 border-red-200/80'
                          : 'bg-emerald-50/40 border-emerald-200/80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-slate-900 flex items-center gap-2">
                          <span className="font-mono">{ord.boxToken}</span>
                          <span>{ord.customerName}</span>
                        </div>
                        <span
                          className={`font-semibold capitalize ${
                            isIssue ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {ord.orderStatus.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {ord.zoneName} · {ord.messAddress}
                      </div>
                      {(ord.returnReason || ord.returnNote) && (
                        <div className="text-[11px] text-red-900 bg-white/90 border border-red-200 rounded-lg px-2.5 py-1.5">
                          <span className="font-bold">{ord.returnReason || 'Return'}: </span>
                          <span>{ord.returnNote || 'Returned to kitchen'}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Settlement Proof History */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Payment Settlements & Proofs ({filteredSettlements.length})
              </h3>
              {filteredSettlements.length === 0 ? (
                <p className="text-xs text-slate-500 py-3 text-center">
                  No settlements recorded in this date range.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {filteredSettlements.map((s) => (
                    <div
                      key={s.id}
                      className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          {s.deliveredCount} deliveries · Earned {formatTaka(s.riderEarnings)}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {formatShortTime(s.settledAt)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-800 font-bold uppercase">
                          {s.paymentMethod || 'cash'}
                        </span>
                        {s.paymentTrxId && (
                          <CopyableText
                            text={s.paymentTrxId}
                            className="font-mono text-[11px] text-slate-800 bg-white border border-slate-200 px-2 py-0.5 rounded-md"
                          />
                        )}
                        <span className="font-mono text-slate-600">
                          Cash Handed Over: {formatTaka(s.netCashHandedOver)}
                        </span>
                      </div>
                      {s.paymentNote && (
                        <p className="text-[11px] text-slate-600">Note: {s.paymentNote}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Mobile App Fixed 3-Tab Bottom Navigation Bar */}
      <nav
        aria-label="Rider mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-[62px] bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-3 px-2 pb-[env(safe-area-inset-bottom)]"
      >
        <button
          type="button"
          onClick={() => setActiveTab('stops')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
            activeTab === 'stops' ? 'text-amber-800' : 'text-slate-500'
          }`}
        >
          <span className="relative">
            <ListChecks className="w-4 h-4" />
            {orderedActiveEntries.length > 0 && (
              <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-700 text-white text-[10px] font-mono font-bold flex items-center justify-center">
                {orderedActiveEntries.length}
              </span>
            )}
          </span>
          <span>{lang === 'bn' ? 'স্টপ' : 'Stops'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('route')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
            activeTab === 'route' ? 'text-amber-800' : 'text-slate-500'
          }`}
        >
          <Route className="w-4 h-4" />
          <span>{lang === 'bn' ? 'রুট ম্যাপ' : 'Route Map'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
            activeTab === 'history' ? 'text-amber-800' : 'text-slate-500'
          }`}
        >
          <History className="w-4 h-4" />
          <span>{lang === 'bn' ? 'হিসাব' : 'History & Pay'}</span>
        </button>
      </nav>

      {/* Slide-Up Delivery Problem / Return Reason Bottom Sheet */}
      {returnTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={() => setReturnTarget(null)}
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
          />
          <form
            onSubmit={handleConfirmReturn}
            className="relative z-10 w-full sm:max-w-lg max-h-[90vh] bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600" />
                  <span>Delivery Problem / Return — {returnTarget.boxToken}</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {returnTarget.customerName} · {returnTarget.customerPhone}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReturnTarget(null)}
                className="w-9 h-9 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Status Type */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setReturnActionType('mark_returned')}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                    returnActionType === 'mark_returned'
                      ? 'bg-red-700 border-red-700 text-white'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  Return Meal to Kitchen
                </button>
                <button
                  type="button"
                  onClick={() => setReturnActionType('mark_unreachable')}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                    returnActionType === 'mark_unreachable'
                      ? 'bg-amber-700 border-amber-700 text-white'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  Customer Unreachable
                </button>
              </div>

              {/* Quick Reason Chips */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Select Return / Problem Reason *
                </label>
                <div className="grid grid-cols-1 gap-1.5">
                  {DELIVERY_RETURN_REASONS.map((r) => {
                    const selected = returnReason === r.labelEn;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setReturnReason(r.labelEn)}
                        className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-left text-xs transition-colors cursor-pointer ${
                          selected
                            ? 'bg-red-50 border-red-500 text-red-950 font-bold'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div>{r.labelEn}</div>
                        <div className="text-[11px] font-bn opacity-80">{r.labelBn}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Detailed Rider Note */}
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  Detailed Note for Admin & Customer History
                </label>
                <textarea
                  rows={3}
                  maxLength={220}
                  value={returnNote}
                  onChange={(e) => setReturnNote(e.target.value)}
                  placeholder="Write what happened (e.g. Called 3 times at gate, guard said student left campus)…"
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setReturnTarget(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === returnTarget.id}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busyId === returnTarget.id ? 'Saving…' : 'Confirm Return & Notify Admin'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
