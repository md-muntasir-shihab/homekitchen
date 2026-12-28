'use client';

import React, { useEffect } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
} from '@vis.gl/react-google-maps';
import { Bike, Home, MapPin, Store } from 'lucide-react';
import type { RiderLiveLocation } from '@/lib/types';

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
  if (!mapsApiKey) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 flex items-center gap-2">
        <MapPin className="w-4 h-4 text-amber-700 shrink-0" />
        <span>
          Live map preview unavailable — Rider coordinates ({riderLocation.lat.toFixed(4)},{' '}
          {riderLocation.lng.toFixed(4)}).
        </span>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white">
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
              </div>
            </AdvancedMarker>
          </GoogleMap>
        </APIProvider>
      </div>
    </div>
  );
}
