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
import {
  Clock,
  Crosshair,
  ExternalLink,
  MapPin,
  Navigation,
} from 'lucide-react';
import {
  buildGoogleMapsDirectionsUrl,
  formatDistance,
  formatDuration,
  isValidCoord,
} from '@/lib/geo';
import { formatTaka } from '@/lib/numerals';
import { useGoogleMapsHealth } from './MapsQuotaBanner';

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
  routeSource?: 'google_routes' | 'estimated_local';
  travelMode?: 'TWO_WHEELER' | 'BICYCLE' | 'DRIVE';
  selectedOrderId: string | null;
  onSelectOrder: (orderId: string | null) => void;
  settingOriginMode?: boolean;
  onPickOrigin?: (coords: { lat: number; lng: number }) => void;
}

function RoutePolylineAndBounds({
  originLat,
  originLng,
  stopsKey,
  stops,
  encodedPolyline,
  routeSource,
  skipFitBounds,
}: {
  originLat: number;
  originLng: number;
  stopsKey: string;
  stops: RiderMapStop[];
  encodedPolyline: string;
  routeSource: 'google_routes' | 'estimated_local';
  skipFitBounds: boolean;
}) {
  const map = useMap();
  const geometryLib = useMapsLibrary('geometry');
  const polylineRef = useRef<google.maps.Polyline | null>(null);

  useEffect(() => {
    if (!map) return;

    if (polylineRef.current) {
      polylineRef.current.setMap(null);
      polylineRef.current = null;
    }

    const validStops = stops.filter((s) => isValidCoord(s.lat, s.lng));
    let drawnPath: Array<google.maps.LatLng | google.maps.LatLngLiteral> = [];

    if (encodedPolyline && geometryLib?.encoding && routeSource === 'google_routes') {
      drawnPath = geometryLib.encoding.decodePath(encodedPolyline);
    }

    if (drawnPath.length < 2 && validStops.length > 0) {
      drawnPath = [
        { lat: originLat, lng: originLng },
        ...validStops.map((s) => ({ lat: s.lat, lng: s.lng })),
      ];
    }

    if (drawnPath.length >= 2) {
      const isEstimate = routeSource !== 'google_routes';
      polylineRef.current = new google.maps.Polyline({
        path: drawnPath,
        geodesic: true,
        strokeColor: isEstimate ? '#0F766E' : '#B45309',
        strokeOpacity: isEstimate ? 0 : 0.92,
        strokeWeight: 4.5,
        icons: isEstimate
          ? [
              {
                icon: {
                  path: 'M 0,-1 0,1',
                  strokeOpacity: 0.9,
                  strokeWeight: 4,
                  scale: 3.5,
                },
                offset: '0',
                repeat: '16px',
              },
            ]
          : undefined,
        map,
      });
    }

    if (!skipFitBounds) {
      const bounds = new google.maps.LatLngBounds();
      if (isValidCoord(originLat, originLng)) {
        bounds.extend({ lat: originLat, lng: originLng });
      }
      for (const s of validStops) {
        bounds.extend({ lat: s.lat, lng: s.lng });
      }
      if (validStops.length > 0) {
        map.fitBounds(bounds, 52);
      } else if (isValidCoord(originLat, originLng)) {
        map.setCenter({ lat: originLat, lng: originLng });
        map.setZoom(15);
      }
    }

    return () => {
      if (polylineRef.current) {
        polylineRef.current.setMap(null);
        polylineRef.current = null;
      }
    };
    // Primitive keys prevent overlay thrashing
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, geometryLib, encodedPolyline, routeSource, originLat, originLng, stopsKey, skipFitBounds]);

  return null;
}

export default function RiderRouteMap({
  mapsApiKey,
  origin,
  stops,
  encodedPolyline,
  routeSource = 'google_routes',
  travelMode = 'TWO_WHEELER',
  selectedOrderId,
  onSelectOrder,
  settingOriginMode = false,
  onPickOrigin,
}: RiderRouteMapProps) {
  const mapsIssue = useGoogleMapsHealth();
  const mapUnavailable = !mapsApiKey || mapsIssue === 'auth';
  const [activeInfoStop, setActiveInfoStop] = useState<RiderMapStop | null>(null);

  const stopsKey = stops.map((s) => `${s.orderId}:${s.serial}:${s.lat}:${s.lng}`).join('|');
  const fullRouteUrl = buildGoogleMapsDirectionsUrl(origin, stops, travelMode);

  if (mapUnavailable) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
            <MapPin className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Recommended Sequence Ready ({stops.length} stop{stops.length !== 1 ? 's' : ''})
            </span>
          </div>
          {stops.length > 0 && (
            <a
              href={fullRouteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>Start Full Route in Maps</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
        <p className="text-[11px] text-slate-500">
          In-app map tiles are unavailable right now — your stops below are sorted in optimal order. Use the navigation button to launch turn-by-turn directions in Google Maps.
        </p>
        {stops.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {stops.map((stop) => (
              <div
                key={stop.orderId}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-6 h-6 rounded-full bg-amber-700 text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                    {stop.serial}
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">
                      {stop.boxToken} · {stop.customerName}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {stop.messAddress}
                      {stop.legDistanceMeters !== undefined
                        ? ` · ${formatDistance(stop.legDistanceMeters)} (~${formatDuration(
                            stop.legDurationSeconds ?? 0
                          )})`
                        : ''}
                    </div>
                  </div>
                </div>
                <a
                  href={buildGoogleMapsDirectionsUrl(origin, [stop], travelMode)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[34px] px-2.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                >
                  <Navigation className="w-3 h-3" />
                  <span>Go</span>
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      {/* Subtle Legend & Tap Mode Bar */}
      <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 text-slate-600">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
            <span
              className={`inline-block w-4 h-1 rounded-full ${
                routeSource === 'google_routes'
                  ? 'bg-amber-700'
                  : 'border-t-2 border-dashed border-teal-700'
              }`}
            />
            {routeSource === 'google_routes' ? 'Google Traffic Route' : 'Estimated Path'}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" />
            <span>{origin.label}</span>
          </span>
        </div>

        {settingOriginMode && (
          <span className="font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
            <Crosshair className="w-3 h-3" />
            Tap map to set your position
          </span>
        )}
      </div>

      <div className="w-full h-[320px] sm:h-[380px] bg-slate-100">
        <APIProvider apiKey={mapsApiKey} language="en" region="BD" libraries={['marker', 'geometry']}>
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={{ lat: origin.lat, lng: origin.lng }}
            defaultZoom={15}
            gestureHandling="greedy"
            streetViewControl={false}
            mapTypeControl={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            onClick={(ev) => {
              if (settingOriginMode && onPickOrigin && ev.detail.latLng) {
                onPickOrigin({
                  lat: Number(ev.detail.latLng.lat.toFixed(6)),
                  lng: Number(ev.detail.latLng.lng.toFixed(6)),
                });
                return;
              }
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
              routeSource={routeSource}
              skipFitBounds={settingOriginMode}
            />

            {/* Rider / Kitchen Origin Pin (draggable when onPickOrigin supplied) */}
            <AdvancedMarker
              position={{ lat: origin.lat, lng: origin.lng }}
              title={origin.label}
              zIndex={35}
              draggable={Boolean(onPickOrigin)}
              onDragEnd={(ev) => {
                if (onPickOrigin && ev.latLng) {
                  onPickOrigin({
                    lat: Number(ev.latLng.lat().toFixed(6)),
                    lng: Number(ev.latLng.lng().toFixed(6)),
                  });
                }
              }}
            >
              <div className="px-2.5 py-1 rounded-full bg-slate-900 text-white text-[11px] font-bold shadow-lg border-2 border-white flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>{origin.label}</span>
              </div>
            </AdvancedMarker>

            {/* Serially Numbered Delivery Stop Pins (#1, #2, #3...) */}
            {stops.map((stop) => {
              if (!isValidCoord(stop.lat, stop.lng)) return null;
              const isSelected = selectedOrderId === stop.orderId;
              return (
                <AdvancedMarker
                  key={stop.orderId}
                  position={{ lat: stop.lat, lng: stop.lng }}
                  title={`Stop #${stop.serial}: ${stop.boxToken} — ${stop.customerName}`}
                  zIndex={isSelected ? 40 : 25 - stop.serial}
                  onClick={() => {
                    setActiveInfoStop(stop);
                    onSelectOrder(stop.orderId);
                  }}
                >
                  <div
                    className={`flex items-center justify-center rounded-full font-mono font-bold shadow-md border-2 transition-transform cursor-pointer ${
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
                <div className="p-1 max-w-[235px] space-y-1.5 text-xs">
                  <div className="font-bold text-slate-900 flex items-center justify-between gap-2">
                    <span>
                      Stop #{activeInfoStop.serial} · {activeInfoStop.boxToken}
                    </span>
                  </div>
                  <div className="font-semibold text-slate-800">{activeInfoStop.customerName}</div>
                  <div className="text-slate-600 leading-snug">{activeInfoStop.messAddress}</div>
                  {activeInfoStop.legDistanceMeters !== undefined && (
                    <div className="text-[11px] font-mono text-amber-900 inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>
                        {formatDistance(activeInfoStop.legDistanceMeters)} · ~
                        {formatDuration(activeInfoStop.legDurationSeconds ?? 0)}
                      </span>
                    </div>
                  )}
                  {activeInfoStop.deliveryNote && (
                    <div className="text-amber-900 bg-amber-50 px-2 py-1 rounded font-bn">
                      Note: {activeInfoStop.deliveryNote}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <span className="font-mono font-bold text-slate-900">
                      COD: {formatTaka(activeInfoStop.codDue)}
                    </span>
                    <a
                      href={buildGoogleMapsDirectionsUrl(origin, [activeInfoStop], travelMode)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2 py-1 rounded-md bg-amber-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Navigation className="w-3 h-3" />
                      <span>Go</span>
                    </a>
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
