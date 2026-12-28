'use client';

import React, { useEffect, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import { Crosshair, Loader2, MapPin } from 'lucide-react';
import type { Lang } from '@/lib/i18n';

interface DeliveryPinPickerProps {
  mapsApiKey: string;
  lat: number;
  lng: number;
  onChange: (coords: { lat: number; lng: number }) => void;
  lang: Lang;
}

function MapCameraSync({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    map.panTo({ lat, lng });
  }, [map, lat, lng]);
  return null;
}

export default function DeliveryPinPicker({
  mapsApiKey,
  lat,
  lng,
  onChange,
  lang,
}: DeliveryPinPickerProps) {
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const handleLocateMe = () => {
    setGeoError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError(
        lang === 'bn'
          ? 'এই ব্রাউজারে লোকেশন সাপোর্ট নেই — ম্যাপে ট্যাপ করে পিন বসান।'
          : 'Geolocation is unavailable here — tap the map to place your pin.'
      );
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        onChange({ lat: nextLat, lng: nextLng });
      },
      () => {
        setLocating(false);
        setGeoError(
          lang === 'bn'
            ? 'লোকেশন পারমিশন পাওয়া যায়নি। ম্যাপে ট্যাপ করে গেট পিন করুন।'
            : 'Location permission declined. Tap the map to place your delivery pin.'
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  if (!mapsApiKey) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 flex items-center gap-2">
        <MapPin className="w-4 h-4 text-amber-700 shrink-0" />
        <span>
          {lang === 'bn'
            ? 'এরিয়া অনুযায়ী লোকেশন সেট আছে। নিচে বিস্তারিত ঠিকানা লিখুন।'
            : 'Delivery area coordinates set automatically. Enter your full address below.'}
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-amber-700" />
          <span>
            {lang === 'bn'
              ? 'ম্যাপে আপনার গেট/বাসা পিন করুন (রাইডারের সুবিধার জন্য)'
              : 'Pin your gate / building on the map (for faster delivery)'}
          </span>
        </span>
        <button
          type="button"
          onClick={handleLocateMe}
          disabled={locating}
          className="min-h-[34px] px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
        >
          {locating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Crosshair className="w-3.5 h-3.5" />
          )}
          <span>{lang === 'bn' ? 'আমার লোকেশন দিন' : 'Use My Location'}</span>
        </button>
      </div>

      {/* Explicit height container required for Google Maps (CF2) */}
      <div className="w-full h-[210px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
        <APIProvider apiKey={mapsApiKey} language={lang === 'bn' ? 'bn' : 'en'} region="BD">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={{ lat, lng }}
            defaultZoom={16}
            gestureHandling="cooperative"
            disableDefaultUI={false}
            streetViewControl={false}
            mapTypeControl={false}
            fullscreenControl={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            onClick={(ev) => {
              const pt = ev.detail.latLng;
              if (pt) {
                onChange({
                  lat: Number(pt.lat.toFixed(6)),
                  lng: Number(pt.lng.toFixed(6)),
                });
              }
            }}
            className="w-full h-full"
          >
            <MapCameraSync lat={lat} lng={lng} />
            <AdvancedMarker
              position={{ lat, lng }}
              draggable
              title={lang === 'bn' ? 'ডেলিভারি লোকেশন' : 'Delivery location'}
              onDragEnd={(ev) => {
                const pos = ev.latLng;
                if (pos) {
                  onChange({
                    lat: Number(pos.lat().toFixed(6)),
                    lng: Number(pos.lng().toFixed(6)),
                  });
                }
              }}
            >
              <Pin
                background="#B45309"
                borderColor="#78350F"
                glyphColor="#FFFFFF"
                scale={1.15}
              />
            </AdvancedMarker>
          </GoogleMap>
        </APIProvider>
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-500">
        <span>
          {lang === 'bn'
            ? 'ম্যাপে ট্যাপ করে বা পিন টেনে সঠিক জায়গায় বসান'
            : 'Tap anywhere or drag the pin to fine-tune your gate location'}
        </span>
        <span className="font-mono tabular-nums text-slate-400">
          {lat.toFixed(4)}, {lng.toFixed(4)}
        </span>
      </div>

      {geoError && <p className="text-[11px] text-amber-800">{geoError}</p>}
    </div>
  );
}
