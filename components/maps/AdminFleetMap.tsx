'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
} from '@vis.gl/react-google-maps';
import { Bike, Clock, MapPin, Navigation, Radio, Store } from 'lucide-react';
import type { OrderRecord, RiderAccount } from '@/lib/types';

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
    second: '2-digit',
    hour12: true,
    timeZone: 'Asia/Dhaka',
  }).format(d);
}

function FitFleetBounds({
  points,
}: {
  points: Array<{ lat: number; lng: number }>;
}) {
  const map = useMap();

  // Stabilize bounds key so effect only refits when coordinates actually change
  const boundsKey = points.map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join('|');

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
    map.fitBounds(bounds, 54);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, boundsKey]);

  return null;
}

export default function AdminFleetMap({
  mapsApiKey,
  kitchenLat,
  kitchenLng,
  riders,
  orders,
  focusRiderId = null,
  heightClass = 'h-[280px] sm:h-[340px]',
  lang = 'en',
  onSelectRider,
}: AdminFleetMapProps) {
  const [selectedId, setSelectedId] = useState<string | null>(focusRiderId);
  const activeFocusId = focusRiderId ?? selectedId;

  const ridersWithGps = useMemo(
    () => riders.filter((r) => Boolean(r.liveLocation)),
    [riders]
  );

  const liveSharingCount = useMemo(
    () => riders.filter((r) => r.liveLocation?.sharing).length,
    [riders]
  );

  const activeStops = useMemo(() => {
    return orders.filter((o) => {
      if (o.orderStatus !== 'out_for_delivery') return false;
      if (activeFocusId) return o.assignedRiderId === activeFocusId;
      return true;
    });
  }, [orders, activeFocusId]);

  const mapPoints = useMemo(() => {
    const pts: Array<{ lat: number; lng: number }> = [{ lat: kitchenLat, lng: kitchenLng }];
    const visibleRiders = activeFocusId
      ? ridersWithGps.filter((r) => r.id === activeFocusId)
      : ridersWithGps;

    for (const r of visibleRiders) {
      if (r.liveLocation) {
        pts.push({ lat: r.liveLocation.lat, lng: r.liveLocation.lng });
      }
    }
    for (const stop of activeStops) {
      if (Number.isFinite(stop.lat) && Number.isFinite(stop.lng)) {
        pts.push({ lat: stop.lat, lng: stop.lng });
      }
    }
    return pts;
  }, [kitchenLat, kitchenLng, ridersWithGps, activeFocusId, activeStops]);

  const focusedRider = activeFocusId
    ? riders.find((r) => r.id === activeFocusId) ?? null
    : null;

  return (
    <div className="space-y-3">
      {/* Rider Selector Chips (only in fleet mode when > 1 rider) */}
      {!focusRiderId && riders.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className={`min-h-[34px] px-3 py-1 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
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
            const isSharing = Boolean(r.liveLocation?.sharing);
            const hasLast = Boolean(r.liveLocation);
            const stopCount = orders.filter(
              (o) => o.assignedRiderId === r.id && o.orderStatus === 'out_for_delivery'
            ).length;

            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedId(isSelected ? null : r.id)}
                className={`min-h-[34px] px-3 py-1 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-emerald-700 border-emerald-700 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    isSharing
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
                    {stopCount} stop{stopCount > 1 ? 's' : ''}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Status Bar for Focused Rider */}
      {focusedRider && (
        <div className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <Radio
              className={`w-3.5 h-3.5 ${
                focusedRider.liveLocation?.sharing
                  ? 'text-emerald-600 animate-pulse'
                  : 'text-slate-400'
              }`}
            />
            <span className="font-semibold text-slate-900">{focusedRider.name}</span>
            <span className="text-slate-500">
              {focusedRider.liveLocation?.sharing
                ? lang === 'bn'
                  ? 'লাইভ GPS চালু'
                  : 'Live GPS Active'
                : focusedRider.liveLocation
                  ? lang === 'bn'
                    ? 'সর্বশেষ লোকেশন (GPS বন্ধ)'
                    : 'Last Known Pin (GPS Paused)'
                  : lang === 'bn'
                    ? 'এখনো GPS শেয়ার করেননি'
                    : 'No GPS shared yet'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {focusedRider.liveLocation?.updatedAt && (
              <span className="font-mono text-[11px] text-slate-500 inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                <span>{formatDhakaClock(focusedRider.liveLocation.updatedAt)}</span>
              </span>
            )}
            {!focusRiderId && onSelectRider && (
              <button
                type="button"
                onClick={() => onSelectRider(focusedRider.id)}
                className="text-xs font-semibold text-amber-800 hover:underline cursor-pointer"
              >
                {lang === 'bn' ? 'প্রোফাইল খুলুন →' : 'Open Profile →'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Google Map Canvas */}
      {!mapsApiKey ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 space-y-2">
          <div className="flex items-center gap-2 font-semibold text-slate-800">
            <MapPin className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              {lang === 'bn'
                ? 'ম্যাপ প্রিভিউ লোড হয়নি — রাইডার কোঅর্ডিনেট তালিকা:'
                : 'Map key unavailable — Live Rider Coordinates:'}
            </span>
          </div>
          {ridersWithGps.length === 0 ? (
            <p className="text-slate-500">No rider has enabled Live GPS yet.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px]">
              {ridersWithGps.map((r) => (
                <div key={r.id} className="p-2 rounded-lg bg-white border border-slate-200">
                  <strong>{r.name}</strong>: {r.liveLocation!.lat.toFixed(5)},{' '}
                  {r.liveLocation!.lng.toFixed(5)} (
                  {r.liveLocation!.sharing ? 'LIVE' : 'Last known'})
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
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
                className="w-full h-full"
              >
                <FitFleetBounds points={mapPoints} />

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

                {/* Active Out-for-Delivery Customer Drop-off Pins */}
                {activeStops.map((stop) => (
                  <AdvancedMarker
                    key={stop.id}
                    position={{ lat: stop.lat, lng: stop.lng }}
                    title={`${stop.boxToken} · ${stop.messAddress}`}
                    zIndex={20}
                  >
                    <div className="px-2 py-0.5 rounded-full bg-amber-700 text-white text-[10px] font-mono font-bold border-2 border-white shadow flex items-center gap-1 whitespace-nowrap">
                      <MapPin className="w-2.5 h-2.5" />
                      <span>{stop.boxToken}</span>
                    </div>
                  </AdvancedMarker>
                ))}

                {/* Rider Live / Last-Known GPS Markers */}
                {(activeFocusId
                  ? ridersWithGps.filter((r) => r.id === activeFocusId)
                  : ridersWithGps
                ).map((r) => {
                  const loc = r.liveLocation!;
                  return (
                    <AdvancedMarker
                      key={r.id}
                      position={{ lat: loc.lat, lng: loc.lng }}
                      title={`${r.name} (${loc.sharing ? 'Live GPS' : 'Last known'})`}
                      zIndex={loc.sharing ? 45 : 30}
                      onClick={() => {
                        if (!focusRiderId) setSelectedId(r.id);
                      }}
                    >
                      <div
                        className={`px-3 py-1.5 rounded-full text-white text-xs font-bold border-2 border-white shadow-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                          loc.sharing ? 'bg-emerald-700' : 'bg-slate-600'
                        }`}
                      >
                        <Bike className="w-3.5 h-3.5" />
                        <span>{r.name}</span>
                        {loc.sharing && (
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-200 animate-ping" />
                        )}
                      </div>
                    </AdvancedMarker>
                  );
                })}
              </GoogleMap>
            </APIProvider>
          </div>
        </div>
      )}

      {ridersWithGps.length === 0 && (
        <p className="text-[11px] text-slate-500">
          {lang === 'bn'
            ? 'কোনো রাইডার এখনো /rider প্যানেল থেকে "Live GPS" চালু করেননি — চালু করা মাত্রই এখানে তাঁদের লাইভ পিন দেখা যাবে।'
            : 'No rider has enabled "Live GPS" in the /rider portal yet — pins appear automatically as soon as they start sharing.'}
        </p>
      )}
    </div>
  );
}
