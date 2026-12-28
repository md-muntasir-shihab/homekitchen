'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { MapPin, Navigation } from 'lucide-react';
import { formatTaka } from '@/lib/numerals';

export interface RiderMapStop {
  orderId: string;
  serial: number;
  boxToken: string;
  customerName: string;
  messAddress: string;
  deliveryNote: string;
  codDue: number;
  lat: number;
  lng: number;
  legDistanceMeters?: number;
  legDurationSeconds?: number;
}

interface RiderRouteMapProps {
  mapsApiKey: string;
  origin: { lat: number; lng: number; label: string };
  stops: RiderMapStop[];
  encodedPolyline: string;
  selectedOrderId: string | null;
  onSelectOrder: (orderId: string | null) => void;
}

function RoutePolylineAndBounds({
  originLat,
  originLng,
  stopsKey,
  stops,
  encodedPolyline,
}: {
  originLat: number;
  originLng: number;
  stopsKey: string;
  stops: RiderMapStop[];
  encodedPolyline: string;
}) {
  const map = useMap();
  const geometryLib = useMapsLibrary('geometry');
  const polylineRef = useRef<google.maps.Polyline | null>(null);

  useEffect(() => {
    if (!map) return;

    // Clean up previous polyline
    if (polylineRef.current) {
      polylineRef.current.setMap(null);
      polylineRef.current = null;
    }

    if (encodedPolyline && geometryLib?.encoding) {
      const path = geometryLib.encoding.decodePath(encodedPolyline);
      if (path.length > 0) {
        polylineRef.current = new google.maps.Polyline({
          path,
          geodesic: true,
          strokeColor: '#B45309',
          strokeOpacity: 0.9,
          strokeWeight: 4.5,
          map,
        });
      }
    }

    // Fit bounds cleanly across origin and stops
    const bounds = new google.maps.LatLngBounds();
    bounds.extend({ lat: originLat, lng: originLng });
    for (const s of stops) {
      bounds.extend({ lat: s.lat, lng: s.lng });
    }
    if (stops.length > 0) {
      map.fitBounds(bounds, 48);
    } else {
      map.setCenter({ lat: originLat, lng: originLng });
      map.setZoom(15);
    }

    return () => {
      if (polylineRef.current) {
        polylineRef.current.setMap(null);
        polylineRef.current = null;
      }
    };
    // Primitive dependency keys prevent infinite re-render / overlay churn
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, geometryLib, encodedPolyline, originLat, originLng, stopsKey]);

  return null;
}

export default function RiderRouteMap({
  mapsApiKey,
  origin,
  stops,
  encodedPolyline,
  selectedOrderId,
  onSelectOrder,
}: RiderRouteMapProps) {
  const [activeInfoStop, setActiveInfoStop] = useState<RiderMapStop | null>(null);

  const stopsKey = stops.map((s) => `${s.orderId}:${s.serial}:${s.lat}:${s.lng}`).join('|');

  if (!mapsApiKey) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-600 flex items-center gap-2">
        <MapPin className="w-4 h-4 text-amber-700 shrink-0" />
        <span>Google Maps key is unavailable — open individual stop pins using the navigation buttons below.</span>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      <div className="w-full h-[300px] sm:h-[360px] bg-slate-100">
        <APIProvider apiKey={mapsApiKey} language="en" region="BD" libraries={['marker', 'geometry']}>
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={{ lat: origin.lat, lng: origin.lng }}
            defaultZoom={15}
            gestureHandling="greedy"
            streetViewControl={false}
            mapTypeControl={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            onClick={() => {
              setActiveInfoStop(null);
              onSelectOrder(null);
            }}
            className="w-full h-full"
          >
            <RoutePolylineAndBounds
              originLat={origin.lat}
              originLng={origin.lng}
              stopsKey={stopsKey}
              stops={stops}
              encodedPolyline={encodedPolyline}
            />

            {/* Rider / Kitchen Origin Pin */}
            <AdvancedMarker
              position={{ lat: origin.lat, lng: origin.lng }}
              title={origin.label}
              zIndex={30}
            >
              <div className="px-2.5 py-1 rounded-full bg-slate-900 text-white text-[11px] font-bold shadow-md border-2 border-white flex items-center gap-1 whitespace-nowrap">
                <Navigation className="w-3 h-3 text-amber-400" />
                <span>{origin.label}</span>
              </div>
            </AdvancedMarker>

            {/* Serially Numbered Delivery Stop Pins (#1, #2, #3...) */}
            {stops.map((stop) => {
              const isSelected = selectedOrderId === stop.orderId;
              return (
                <AdvancedMarker
                  key={stop.orderId}
                  position={{ lat: stop.lat, lng: stop.lng }}
                  title={`Stop #${stop.serial}: ${stop.boxToken} — ${stop.customerName}`}
                  zIndex={isSelected ? 40 : 20 - stop.serial}
                  onClick={() => {
                    setActiveInfoStop(stop);
                    onSelectOrder(stop.orderId);
                  }}
                >
                  <div
                    className={`flex items-center justify-center rounded-full font-mono font-bold shadow-md border-2 transition-transform ${
                      isSelected
                        ? 'w-9 h-9 bg-slate-900 text-white border-amber-400 scale-110 text-sm'
                        : 'w-8 h-8 bg-amber-700 text-white border-white text-xs'
                    }`}
                  >
                    {stop.serial}
                  </div>
                </AdvancedMarker>
              );
            })}

            {activeInfoStop && (
              <InfoWindow
                position={{ lat: activeInfoStop.lat, lng: activeInfoStop.lng }}
                onCloseClick={() => {
                  setActiveInfoStop(null);
                  onSelectOrder(null);
                }}
              >
                <div className="p-1 max-w-[220px] space-y-1 text-xs">
                  <div className="font-bold text-slate-900">
                    Stop #{activeInfoStop.serial} · {activeInfoStop.boxToken}
                  </div>
                  <div className="font-medium text-slate-800">{activeInfoStop.customerName}</div>
                  <div className="text-slate-600">{activeInfoStop.messAddress}</div>
                  {activeInfoStop.deliveryNote && (
                    <div className="text-amber-900 bg-amber-50 px-2 py-1 rounded font-bn">
                      Note: {activeInfoStop.deliveryNote}
                    </div>
                  )}
                  <div className="font-mono font-semibold text-slate-900 pt-0.5">
                    COD: {formatTaka(activeInfoStop.codDue)}
                  </div>
                </div>
              </InfoWindow>
            )}
          </GoogleMap>
        </APIProvider>
      </div>
    </div>
  );
}
