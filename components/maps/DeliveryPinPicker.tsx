'use client';

import React, { useEffect, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  Check,
  Copy,
  Crosshair,
  ExternalLink,
  Link2,
  Loader2,
  MapPin,
} from 'lucide-react';
import {
  buildGoogleMapsPinUrl,
  isValidCoord,
  parseCoordsOrMapsUrl,
} from '@/lib/geo';
import type { Lang } from '@/lib/i18n';
import { useGoogleMapsHealth } from './MapsQuotaBanner';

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
  const mapsIssue = useGoogleMapsHealth();
  const mapUnavailable = !mapsApiKey || mapsIssue === 'auth';

  const [locating, setLocating] = useState(false);
  const [geoMsg, setGeoMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkValue, setLinkValue] = useState('');
  const [copied, setCopied] = useState(false);

  const hasValidCoords = isValidCoord(lat, lng);
  const pinPreviewUrl = hasValidCoords ? buildGoogleMapsPinUrl(lat, lng) : '';

  const handleLocateMe = () => {
    setGeoMsg(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setShowLinkInput(true);
      setGeoMsg({
        type: 'err',
        text:
          lang === 'bn'
            ? 'এই ব্রাউজারে GPS সাপোর্ট নেই — Google Maps লিংক বা কোঅর্ডিনেট পেস্ট করুন।'
            : 'GPS is unavailable in this browser — paste a Google Maps link or coordinates below.',
      });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        onChange({ lat: nextLat, lng: nextLng });
        setGeoMsg({
          type: 'ok',
          text:
            lang === 'bn'
              ? `আপনার লোকেশন সেট হয়েছে (${Math.round(pos.coords.accuracy || 0)} মি. নির্ভুলতা)।`
              : `Your GPS location is set (±${Math.round(pos.coords.accuracy || 0)} m accuracy).`,
        });
      },
      (err) => {
        setLocating(false);
        setShowLinkInput(true);
        const denied = err?.code === 1;
        setGeoMsg({
          type: 'err',
          text: denied
            ? lang === 'bn'
              ? 'লোকেশন পারমিশন বন্ধ আছে। নিচে ম্যাপে ট্যাপ করুন অথবা Google Maps লিংক পেস্ট করুন।'
              : 'Location permission denied. Tap the map or paste a Google Maps link below.'
            : lang === 'bn'
              ? 'GPS সিগন্যাল পাওয়া যায়নি। ম্যাপে ট্যাপ করুন অথবা লিংক পেস্ট করুন।'
              : 'Could not get GPS fix. Tap the map or paste a Google Maps link below.',
        });
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 10000 }
    );
  };

  const handleApplyLink = () => {
    const parsed = parseCoordsOrMapsUrl(linkValue);
    if (!parsed) {
      setGeoMsg({
        type: 'err',
        text:
          lang === 'bn'
            ? 'সঠিক Google Maps লিংক বা Lat, Lng দিন (যেমন: 22.8022, 89.5340)।'
            : 'Enter a valid Google Maps URL or Lat, Lng (e.g. 22.8022, 89.5340).',
      });
      return;
    }
    onChange(parsed);
    setLinkValue('');
    setGeoMsg({
      type: 'ok',
      text:
        lang === 'bn'
          ? `পিন আপডেট হয়েছে: ${parsed.lat.toFixed(5)}, ${parsed.lng.toFixed(5)}`
          : `Pin updated to ${parsed.lat.toFixed(5)}, ${parsed.lng.toFixed(5)}`,
    });
  };

  const handleCopyCoords = async () => {
    if (!hasValidCoords) return;
    try {
      await navigator.clipboard.writeText(`${lat.toFixed(6)}, ${lng.toFixed(6)}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`text-xs font-semibold text-slate-700 flex items-center gap-1.5 ${
            lang === 'bn' ? 'font-bn' : ''
          }`}
        >
          <MapPin className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          <span>
            {lang === 'bn'
              ? 'ডেলিভারি গেট লোকেশন পিন করুন'
              : 'Pin your delivery gate location'}
          </span>
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowLinkInput((prev) => !prev)}
            className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5 text-slate-500" />
            <span>{lang === 'bn' ? 'লিংক/পিন' : 'Link/Coords'}</span>
          </button>
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locating}
            className="min-h-[36px] px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
          >
            {locating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Crosshair className="w-3.5 h-3.5" />
            )}
            <span>{lang === 'bn' ? 'আমার লোকেশন' : 'Use GPS'}</span>
          </button>
        </div>
      </div>

      {/* Expandable Google Maps Link / Coords Input */}
      {(showLinkInput || mapUnavailable) && (
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={linkValue}
              onChange={(e) => setLinkValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleApplyLink();
                }
              }}
              placeholder={
                lang === 'bn'
                  ? 'Google Maps লিংক বা 22.8022, 89.5340 পেস্ট করুন'
                  : 'Paste Google Maps link or 22.8022, 89.5340'
              }
              className="flex-1 min-h-[42px] px-3 py-1.5 text-base sm:text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600"
            />
            <button
              type="button"
              onClick={handleApplyLink}
              className="min-h-[42px] px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer shrink-0 transition-colors"
            >
              {lang === 'bn' ? 'সেট করুন' : 'Set Pin'}
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            {lang === 'bn'
              ? 'Google Maps থেকে শেয়ার/লিংক কপি করে এখানে পেস্ট করলেই সঠিক গেট পিন সেট হবে।'
              : 'Copy a pin URL from Google Maps or enter latitude, longitude directly.'}
          </p>
        </div>
      )}

      {/* Interactive Google Map Canvas OR Clean Fallback Card */}
      {mapUnavailable ? (
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3.5 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-700 text-white flex items-center justify-center shrink-0">
              <MapPin className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1 text-xs">
              <div className="font-bold text-slate-900">
                {lang === 'bn'
                  ? 'ম্যাপ প্রিভিউ বন্ধ — GPS বা লিংক দিয়ে পিন সেট করুন'
                  : 'Live map tiles unavailable — GPS & link pin active'}
              </div>
              <p className="text-[11px] text-slate-600 mt-0.5">
                {lang === 'bn'
                  ? '“আমার লোকেশন” চাপুন অথবা Google Maps লিংক পেস্ট করে নিচে ঠিকানা লিখুন।'
                  : 'Tap "Use GPS" or paste a Google Maps URL above. Coordinates save with your order.'}
              </p>
            </div>
          </div>
          {hasValidCoords && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-amber-200/70">
              <span className="font-mono text-[11px] font-semibold text-slate-800">
                {lat.toFixed(5)}, {lng.toFixed(5)}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyCoords()}
                  className="min-h-[32px] px-2.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>{copied ? (lang === 'bn' ? 'কপিড' : 'Copied') : lang === 'bn' ? 'কপি' : 'Copy'}</span>
                </button>
                <a
                  href={pinPreviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[32px] px-2.5 rounded-lg bg-amber-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  <span>{lang === 'bn' ? 'Maps-এ দেখুন' : 'Verify on Maps'}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="w-full h-[215px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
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
                    const nextLat = Number(pt.lat.toFixed(6));
                    const nextLng = Number(pt.lng.toFixed(6));
                    onChange({ lat: nextLat, lng: nextLng });
                    setGeoMsg({
                      type: 'ok',
                      text:
                        lang === 'bn'
                          ? 'পিন আপডেট হয়েছে — প্রয়োজনে পিন টেনে নিখুঁত করুন।'
                          : 'Pin placed — drag it if you need to fine-tune your gate.',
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

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>
              {lang === 'bn'
                ? 'ম্যাপে ট্যাপ করে বা পিন টেনে গেট ঠিক করুন'
                : 'Tap map or drag pin to fine-tune your gate'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyCoords()}
                className="font-mono tabular-nums text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                title="Copy coordinates"
              >
                <span>
                  {lat.toFixed(4)}, {lng.toFixed(4)}
                </span>
                {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
              </button>
              {hasValidCoords && (
                <a
                  href={pinPreviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-amber-800 hover:underline inline-flex items-center gap-0.5 font-semibold"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Maps</span>
                </a>
              )}
            </div>
          </div>
        </>
      )}

      {geoMsg && (
        <p
          className={`text-[11px] font-medium ${
            geoMsg.type === 'ok' ? 'text-emerald-700' : 'text-amber-800'
          }`}
        >
          {geoMsg.text}
        </p>
      )}
    </div>
  );
}
