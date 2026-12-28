'use client';

import React, { useEffect } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
} from '@vis.gl/react-google-maps';
import { Bike, ExternalLink, Home, MapPin, Store } from 'lucide-react';
import {
  buildGoogleMapsPinUrl,
  formatDistance,
  formatRelativeTime,
  haversineMeters,
} from '@/lib/geo';
import type { RiderLiveLocation } from '@/lib/types';
import { useGoogleMapsHealth } from './MapsQuotaBanner';

interface LiveRiderMapProps {
  mapsApiKey: string;
  customerLat: number;
  customerLng: number;
  customerLabel: string;
  kitchenLat: number;
  kitchenLng: number;
  riderName: string;
  riderLocation: RiderLiveLocation;
}

function FitLiveBounds({
  riderLat,
  riderLng,
  customerLat,
  customerLng,
}: {
  riderLat: number;
  riderLng: number;
  customerLat: number;
  customerLng: number;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    const bounds = new google.maps.LatLngBounds();
    bounds.extend({ lat: riderLat, lng: riderLng });
    bounds.extend({ lat: customerLat, lng: customerLng });
    map.fitBounds(bounds, 56);
  }, [map, riderLat, riderLng, customerLat, customerLng]);

  return null;
}

export default function LiveRiderMap({
  mapsApiKey,
  customerLat,
  customerLng,
  customerLabel,
  kitchenLat,
  kitchenLng,
  riderName,
  riderLocation,
}: LiveRiderMapProps) {
  const mapsIssue = useGoogleMapsHealth();
  const mapUnavailable = !mapsApiKey || mapsIssue === 'auth';
  const distanceMeters = haversineMeters(
    riderLocation.lat,
    riderLocation.lng,
    customerLat,
    customerLng
  );
  const updatedLabel = formatRelativeTime(riderLocation.updatedAt);

  if (mapUnavailable) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
              <Bike className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-900">
                Rider {riderName} · ~{formatDistance(distanceMeters)} away
              </div>
              <div className="text-[11px] text-slate-600">
                {updatedLabel ? `Updated ${updatedLabel} · ` : ''}
                {riderLocation.lat.toFixed(5)}, {riderLocation.lng.toFixed(5)}
              </div>
            </div>
          </div>
          <a
            href={buildGoogleMapsPinUrl(riderLocation.lat, riderLocation.lng)}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>View Rider on Maps</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white">
      <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          {riderName} · ~{formatDistance(distanceMeters)} from your drop-off
        </span>
        <div className="flex items-center gap-3 text-slate-500">
          {updatedLabel && <span>{updatedLabel}</span>}
          <a
            href={buildGoogleMapsPinUrl(riderLocation.lat, riderLocation.lng)}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-amber-800 hover:underline inline-flex items-center gap-1"
          >
            <span>Open in Maps</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      <div className="w-full h-[270px] sm:h-[330px] bg-slate-100">
        <APIProvider apiKey={mapsApiKey} language="en" region="BD" libraries={['marker']}>
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={{ lat: riderLocation.lat, lng: riderLocation.lng }}
            defaultZoom={15}
            gestureHandling="greedy"
            streetViewControl={false}
            mapTypeControl={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            className="w-full h-full"
          >
            <FitLiveBounds
              riderLat={riderLocation.lat}
              riderLng={riderLocation.lng}
              customerLat={customerLat}
              customerLng={customerLng}
            />

            {/* Kitchen Origin Marker */}
            <AdvancedMarker
              position={{ lat: kitchenLat, lng: kitchenLng }}
              title="Kitchen"
              zIndex={10}
            >
              <div className="px-2 py-1 rounded-full bg-slate-700 text-white text-[10px] font-semibold border-2 border-white shadow flex items-center gap-1 whitespace-nowrap">
                <Store className="w-3 h-3" />
                <span>Kitchen</span>
              </div>
            </AdvancedMarker>

            {/* Customer Drop-off Marker */}
            <AdvancedMarker
              position={{ lat: customerLat, lng: customerLng }}
              title={customerLabel}
              zIndex={20}
            >
              <div className="px-2.5 py-1 rounded-full bg-amber-700 text-white text-[11px] font-bold border-2 border-white shadow-md flex items-center gap-1 whitespace-nowrap">
                <Home className="w-3 h-3" />
                <span>Your Drop-off</span>
              </div>
            </AdvancedMarker>

            {/* Live Rider GPS Marker */}
            <AdvancedMarker
              position={{ lat: riderLocation.lat, lng: riderLocation.lng }}
              title={`Rider: ${riderName}`}
              zIndex={40}
            >
              <div className="px-3 py-1.5 rounded-full bg-emerald-700 text-white text-xs font-bold border-2 border-white shadow-lg flex items-center gap-1.5 whitespace-nowrap">
                <Bike className="w-3.5 h-3.5" />
                <span>{riderName}</span>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-200 animate-ping" />
              </div>
            </AdvancedMarker>
          </GoogleMap>
        </APIProvider>
      </div>
    </div>
  );
}
