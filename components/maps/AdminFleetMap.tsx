'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  Bike,
  Check,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
  Navigation,
  Phone,
  Radio,
  Store,
} from 'lucide-react';
import {
  buildGoogleMapsPinUrl,
  formatDistance,
  formatRelativeTime,
  haversineMeters,
  isGpsStale,
  isValidCoord,
} from '@/lib/geo';
import type { OrderRecord, RiderAccount } from '@/lib/types';
import { useGoogleMapsHealth } from './MapsQuotaBanner';

interface AdminFleetMapProps {
  mapsApiKey: string;
  kitchenLat: number;
  kitchenLng: number;
  riders: RiderAccount[];
  orders: OrderRecord[];
  focusRiderId?: string | null;
  heightClass?: string;
  lang?: 'en' | 'bn';
  onSelectRider?: (riderId: string) => void;
}

function formatDhakaClock(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Dhaka',
  }).format(d);
}

function FitFleetBounds({
  points,
  connectorOrigin,
  connectorStops,
}: {
  points: Array<{ lat: number; lng: number }>;
  connectorOrigin: { lat: number; lng: number } | null;
  connectorStops: Array<{ lat: number; lng: number }>;
}) {
  const map = useMap();
  const linesRef = useRef<google.maps.Polyline[]>([]);

  const boundsKey = points.map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join('|');
  const lineKey = connectorOrigin
    ? `${connectorOrigin.lat.toFixed(4)},${connectorOrigin.lng.toFixed(4)}::${connectorStops
        .map((s) => `${s.lat.toFixed(4)},${s.lng.toFixed(4)}`)
        .join('|')}`
    : '';

  useEffect(() => {
    if (!map || points.length === 0) return;
    if (points.length === 1) {
      map.panTo(points[0]);
      map.setZoom(15);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    for (const pt of points) {
      bounds.extend(pt);
    }
    map.fitBounds(bounds, 56);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, boundsKey]);

  useEffect(() => {
    if (!map) return;
    for (const line of linesRef.current) {
      line.setMap(null);
    }
    linesRef.current = [];

    if (connectorOrigin && connectorStops.length > 0) {
      for (const stop of connectorStops) {
        const line = new google.maps.Polyline({
          path: [connectorOrigin, stop],
          geodesic: true,
          strokeOpacity: 0,
          strokeColor: '#047857',
          icons: [
            {
              icon: {
                path: 'M 0,-1 0,1',
                strokeOpacity: 0.75,
                strokeWeight: 3,
                scale: 3,
              },
              offset: '0',
              repeat: '12px',
            },
          ],
          map,
        });
        linesRef.current.push(line);
      }
    }

    return () => {
      for (const line of linesRef.current) {
        line.setMap(null);
      }
      linesRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, lineKey]);

  return null;
}

export default function AdminFleetMap({
  mapsApiKey,
  kitchenLat,
  kitchenLng,
  riders,
  orders,
  focusRiderId = null,
  heightClass = 'h-[300px] sm:h-[360px]',
  lang = 'en',
  onSelectRider,
}: AdminFleetMapProps) {
  const mapsIssue = useGoogleMapsHealth();
  const mapUnavailable = !mapsApiKey || mapsIssue === 'auth';

  const [selectedId, setSelectedId] = useState<string | null>(focusRiderId);
  const [infoRider, setInfoRider] = useState<RiderAccount | null>(null);
  const [infoStop, setInfoStop] = useState<OrderRecord | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeFocusId = focusRiderId ?? selectedId;

  const ridersWithGps = useMemo(
    () => riders.filter((r) => Boolean(r.liveLocation && isValidCoord(r.liveLocation.lat, r.liveLocation.lng))),
    [riders]
  );

  const liveSharingCount = useMemo(
    () => ridersWithGps.filter((r) => r.liveLocation?.sharing && !isGpsStale(r.liveLocation.updatedAt, 10)).length,
    [ridersWithGps]
  );

  const activeStops = useMemo(() => {
    return orders.filter((o) => {
      if (o.orderStatus !== 'out_for_delivery') return false;
      if (activeFocusId) return o.assignedRiderId === activeFocusId;
      return true;
    });
  }, [orders, activeFocusId]);

  const focusedRider = activeFocusId
    ? riders.find((r) => r.id === activeFocusId) ?? null
    : null;

  const mapPoints = useMemo(() => {
    const pts: Array<{ lat: number; lng: number }> = [];
    if (isValidCoord(kitchenLat, kitchenLng)) {
      pts.push({ lat: kitchenLat, lng: kitchenLng });
    }
    const visibleRiders = activeFocusId
      ? ridersWithGps.filter((r) => r.id === activeFocusId)
      : ridersWithGps;

    for (const r of visibleRiders) {
      if (r.liveLocation) {
        pts.push({ lat: r.liveLocation.lat, lng: r.liveLocation.lng });
      }
    }
    for (const stop of activeStops) {
      if (isValidCoord(stop.lat, stop.lng)) {
        pts.push({ lat: stop.lat, lng: stop.lng });
      }
    }
    return pts;
  }, [kitchenLat, kitchenLng, ridersWithGps, activeFocusId, activeStops]);

  const connectorOrigin = useMemo(() => {
    if (focusedRider?.liveLocation && isValidCoord(focusedRider.liveLocation.lat, focusedRider.liveLocation.lng)) {
      return { lat: focusedRider.liveLocation.lat, lng: focusedRider.liveLocation.lng };
    }
    return null;
  }, [focusedRider]);

  const connectorStops = useMemo(() => {
    if (!focusedRider) return [];
    return activeStops
      .filter((s) => isValidCoord(s.lat, s.lng))
      .map((s) => ({ lat: s.lat, lng: s.lng }));
  }, [focusedRider, activeStops]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="space-y-3">
      {/* Rider Selector Chips */}
      {!focusRiderId && riders.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSelectedId(null);
              setInfoRider(null);
            }}
            className={`min-h-[36px] px-3 py-1 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              selectedId === null
                ? 'bg-slate-900 border-slate-900 text-white'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>
              {lang === 'bn'
                ? `সব রাইডার (${liveSharingCount} লাইভ)`
                : `All Fleet (${liveSharingCount} Live)`}
            </span>
          </button>

          {riders.map((r) => {
            const isSelected = selectedId === r.id;
            const loc = r.liveLocation;
            const stale = isGpsStale(loc?.updatedAt, 10);
            const isLive = Boolean(loc?.sharing && !stale);
            const hasLast = Boolean(loc);
            const stopCount = orders.filter(
              (o) => o.assignedRiderId === r.id && o.orderStatus === 'out_for_delivery'
            ).length;

            return (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setSelectedId(isSelected ? null : r.id);
                  setInfoStop(null);
                  setInfoRider(isSelected ? null : r.liveLocation ? r : null);
                }}
                className={`min-h-[36px] px-3 py-1 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-emerald-700 border-emerald-700 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    isLive
                      ? 'bg-emerald-400 animate-pulse'
                      : hasLast
                        ? 'bg-amber-400'
                        : 'bg-slate-300'
                  }`}
                />
                <span>{r.name}</span>
                {stopCount > 0 && (
                  <span
                    className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-amber-50 text-amber-900'
                    }`}
                  >
                    {stopCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Focused Rider Status Strip */}
      {focusedRider && (
        <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Radio
              className={`w-3.5 h-3.5 ${
                focusedRider.liveLocation?.sharing && !isGpsStale(focusedRider.liveLocation.updatedAt, 10)
                  ? 'text-emerald-600 animate-pulse'
                  : 'text-slate-400'
              }`}
            />
            <span className="font-bold text-slate-900">{focusedRider.name}</span>
            <span className="text-slate-600">
              {focusedRider.liveLocation?.sharing
                ? isGpsStale(focusedRider.liveLocation.updatedAt, 10)
                  ? lang === 'bn'
                    ? 'পুরোনো পিন (১০+ মি. আগে)'
                    : 'Stale GPS (10m+ ago)'
                  : lang === 'bn'
                    ? 'লাইভ GPS চালু'
                    : 'Live GPS Active'
                : focusedRider.liveLocation
                  ? lang === 'bn'
                    ? 'সর্বশেষ লোকেশন (বিরতি)'
                    : 'Last Known Pin (Paused)'
                  : lang === 'bn'
                    ? 'এখনো লোকেশন শেয়ার করেননি'
                    : 'No GPS shared yet'}
            </span>
            {focusedRider.liveLocation?.accuracy !== undefined && (
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                ±{focusedRider.liveLocation.accuracy}m
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {focusedRider.liveLocation?.updatedAt && (
              <span className="font-mono text-[11px] text-slate-500 inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                <span>
                  {formatRelativeTime(focusedRider.liveLocation.updatedAt, lang)} (
                  {formatDhakaClock(focusedRider.liveLocation.updatedAt)})
                </span>
              </span>
            )}
            {focusedRider.liveLocation && (
              <a
                href={buildGoogleMapsPinUrl(
                  focusedRider.liveLocation.lat,
                  focusedRider.liveLocation.lng
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-emerald-700 hover:underline inline-flex items-center gap-1"
              >
                <span>Maps</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {!focusRiderId && onSelectRider && (
              <button
                type="button"
                onClick={() => onSelectRider(focusedRider.id)}
                className="text-xs font-semibold text-amber-800 hover:underline cursor-pointer"
              >
                {lang === 'bn' ? 'প্রোফাইল →' : 'Profile →'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Map Canvas OR Styled Fallback */}
      {!mapUnavailable && (
        <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white">
          <div className={`w-full ${heightClass} bg-slate-100`}>
            <APIProvider apiKey={mapsApiKey} language="en" region="BD" libraries={['marker']}>
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={{ lat: kitchenLat, lng: kitchenLng }}
                defaultZoom={14}
                gestureHandling="greedy"
                streetViewControl={false}
                mapTypeControl={false}
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                onClick={() => {
                  setInfoRider(null);
                  setInfoStop(null);
                }}
                className="w-full h-full"
              >
                <FitFleetBounds
                  points={mapPoints}
                  connectorOrigin={connectorOrigin}
                  connectorStops={connectorStops}
                />

                {/* Kitchen Origin Pin */}
                <AdvancedMarker
                  position={{ lat: kitchenLat, lng: kitchenLng }}
                  title="Kitchen Hub"
                  zIndex={10}
                >
                  <div className="px-2.5 py-1 rounded-full bg-slate-900 text-white text-[10px] font-bold border-2 border-white shadow flex items-center gap-1 whitespace-nowrap">
                    <Store className="w-3 h-3 text-amber-400" />
                    <span>Kitchen</span>
                  </div>
                </AdvancedMarker>

                {/* Active Customer Drop-off Pins */}
                {activeStops.map((stop) => {
                  if (!isValidCoord(stop.lat, stop.lng)) return null;
                  return (
                    <AdvancedMarker
                      key={stop.id}
                      position={{ lat: stop.lat, lng: stop.lng }}
                      title={`${stop.boxToken} · ${stop.messAddress}`}
                      zIndex={20}
                      onClick={() => {
                        setInfoRider(null);
                        setInfoStop(stop);
                      }}
                    >
                      <div className="px-2 py-0.5 rounded-full bg-amber-700 text-white text-[10px] font-mono font-bold border-2 border-white shadow flex items-center gap-1 whitespace-nowrap cursor-pointer">
                        <MapPin className="w-2.5 h-2.5" />
                        <span>{stop.boxToken}</span>
                      </div>
                    </AdvancedMarker>
                  );
                })}

                {/* Rider Live / Last-Known Markers */}
                {(activeFocusId
                  ? ridersWithGps.filter((r) => r.id === activeFocusId)
                  : ridersWithGps
                ).map((r) => {
                  const loc = r.liveLocation!;
                  const isLive = Boolean(loc.sharing && !isGpsStale(loc.updatedAt, 10));
                  return (
                    <AdvancedMarker
                      key={r.id}
                      position={{ lat: loc.lat, lng: loc.lng }}
                      title={`${r.name} (${isLive ? 'Live GPS' : 'Last known'})`}
                      zIndex={isLive ? 45 : 30}
                      onClick={() => {
                        if (!focusRiderId) setSelectedId(r.id);
                        setInfoStop(null);
                        setInfoRider(r);
                      }}
                    >
                      <div
                        className={`px-3 py-1.5 rounded-full text-white text-xs font-bold border-2 border-white shadow-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                          isLive ? 'bg-emerald-700' : 'bg-slate-600'
                        }`}
                      >
                        <Bike className="w-3.5 h-3.5" />
                        <span>{r.name}</span>
                        {isLive && (
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-200 animate-ping" />
                        )}
                      </div>
                    </AdvancedMarker>
                  );
                })}

                {infoRider && infoRider.liveLocation && (
                  <InfoWindow
                    position={{
                      lat: infoRider.liveLocation.lat,
                      lng: infoRider.liveLocation.lng,
                    }}
                    onCloseClick={() => setInfoRider(null)}
                  >
                    <div className="p-1 max-w-[230px] space-y-1.5 text-xs">
                      <div className="font-bold text-slate-900 flex items-center gap-1.5">
                        <Bike className="w-3.5 h-3.5 text-emerald-700" />
                        <span>{infoRider.name}</span>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {infoRider.liveLocation.sharing ? 'Live GPS' : 'Paused'} ·{' '}
                        {formatRelativeTime(infoRider.liveLocation.updatedAt)}
                        {infoRider.liveLocation.accuracy !== undefined
                          ? ` (±${infoRider.liveLocation.accuracy}m)`
                          : ''}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {infoRider.liveLocation.lat.toFixed(5)},{' '}
                        {infoRider.liveLocation.lng.toFixed(5)}
                      </div>
                      <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                        <a
                          href={`tel:${infoRider.phone}`}
                          className="px-2 py-1 rounded-md border border-slate-200 text-slate-800 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Phone className="w-3 h-3" />
                          <span>Call</span>
                        </a>
                        <a
                          href={buildGoogleMapsPinUrl(
                            infoRider.liveLocation.lat,
                            infoRider.liveLocation.lng
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2 py-1 rounded-md bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <span>Open Maps</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  </InfoWindow>
                )}

                {infoStop && (
                  <InfoWindow
                    position={{ lat: infoStop.lat, lng: infoStop.lng }}
                    onCloseClick={() => setInfoStop(null)}
                  >
                    <div className="p-1 max-w-[230px] space-y-1 text-xs">
                      <div className="font-bold text-slate-900">
                        {infoStop.boxToken} · {infoStop.customerName}
                      </div>
                      <div className="text-slate-600">{infoStop.messAddress}</div>
                      <div className="pt-1 border-t border-slate-100 flex items-center justify-between gap-2">
                        <a
                          href={`tel:${infoStop.customerPhone}`}
                          className="text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1"
                        >
                          <Phone className="w-3 h-3" />
                          <span>Call</span>
                        </a>
                        <a
                          href={buildGoogleMapsPinUrl(infoStop.lat, infoStop.lng)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2 py-1 rounded-md bg-amber-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <span>Pin</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  </InfoWindow>
                )}
              </GoogleMap>
            </APIProvider>
          </div>
        </div>
      )}

      {/* Rich Fleet Location Cards (Always shown in fallback mode & compact grid in fleet mode) */}
      {(mapUnavailable || (!focusRiderId && riders.length > 0)) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {(activeFocusId ? riders.filter((r) => r.id === activeFocusId) : riders).map((r) => {
            const loc = r.liveLocation;
            const stale = isGpsStale(loc?.updatedAt, 10);
            const isLive = Boolean(loc?.sharing && !stale);
            const assignedStops = orders.filter(
              (o) => o.assignedRiderId === r.id && o.orderStatus === 'out_for_delivery'
            );
            const nearestDist =
              loc && assignedStops.length > 0
                ? Math.min(
                    ...assignedStops
                      .filter((s) => isValidCoord(s.lat, s.lng))
                      .map((s) => haversineMeters(loc.lat, loc.lng, s.lat, s.lng))
                  )
                : null;
            const coordsStr = loc ? `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}` : '';

            return (
              <div
                key={r.id}
                className={`p-3 rounded-xl border bg-white space-y-2 transition-colors ${
                  selectedId === r.id ? 'border-emerald-500 ring-1 ring-emerald-500/20' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isLive ? 'bg-emerald-500 animate-pulse' : loc ? 'bg-amber-400' : 'bg-slate-300'
                        }`}
                      />
                      <span className="text-xs font-bold text-slate-900 truncate">{r.name}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {loc
                        ? `${isLive ? 'Live' : 'Last seen'} · ${formatRelativeTime(loc.updatedAt, lang)}`
                        : lang === 'bn'
                          ? 'এখনো GPS চালু করেননি'
                          : 'No GPS shared yet'}
                      {loc?.accuracy !== undefined ? ` · ±${loc.accuracy}m` : ''}
                    </div>
                  </div>
                  <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 shrink-0">
                    {assignedStops.length} stop{assignedStops.length !== 1 ? 's' : ''}
                  </span>
                </div>

                {loc && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 text-[11px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => void handleCopy(r.id, coordsStr)}
                        className="font-mono text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                        title="Copy coordinates"
                      >
                        <span className="truncate">{coordsStr}</span>
                        {copiedId === r.id ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                      {nearestDist !== null && Number.isFinite(nearestDist) && (
                        <span className="text-amber-800 font-semibold">
                          · {formatDistance(nearestDist, lang)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={buildGoogleMapsPinUrl(loc.lat, loc.lng)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-emerald-700 hover:underline inline-flex items-center gap-0.5"
                      >
                        <span>Maps</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      {!focusRiderId && onSelectRider && (
                        <button
                          type="button"
                          onClick={() => onSelectRider(r.id)}
                          className="font-semibold text-amber-800 hover:underline cursor-pointer"
                        >
                          {lang === 'bn' ? 'প্রোফাইল' : 'Profile'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {ridersWithGps.length === 0 && (
        <p className="text-[11px] text-slate-500">
          {lang === 'bn'
            ? 'কোনো রাইডার এখনো /rider প্যানেল থেকে লোকেশন সেট বা লাইভ GPS চালু করেননি।'
            : 'No rider has shared or pinned their location in the /rider portal yet.'}
        </p>
      )}
    </div>
  );
}
