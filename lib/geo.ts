export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface OptimizableStop extends GeoPoint {
  orderId: string;
}

export interface OptimizedStopResult {
  orderId: string;
  serial: number;
  legDistanceMeters: number;
  legDurationSeconds: number;
  cumulativeDurationSeconds: number;
}

export function isValidCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

/** Great-circle distance between two coordinates in meters. */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function estimateTravelSeconds(
  roadMeters: number,
  travelMode: 'TWO_WHEELER' | 'BICYCLE' | 'DRIVE'
): number {
  // Average urban Khulna speeds including minor stops/intersections
  const metersPerSecond =
    travelMode === 'BICYCLE' ? 3.8 : travelMode === 'DRIVE' ? 5.6 : 6.2;
  if (roadMeters <= 0) return 0;
  return Math.max(60, Math.round(roadMeters / metersPerSecond));
}

function routePathLengthMeters(
  origin: GeoPoint,
  order: OptimizableStop[],
  returnTo?: GeoPoint
): number {
  if (order.length === 0) return 0;
  let total = haversineMeters(origin.lat, origin.lng, order[0].lat, order[0].lng);
  for (let i = 0; i < order.length - 1; i++) {
    total += haversineMeters(
      order[i].lat,
      order[i].lng,
      order[i + 1].lat,
      order[i + 1].lng
    );
  }
  if (returnTo) {
    const last = order[order.length - 1];
    total += haversineMeters(last.lat, last.lng, returnTo.lat, returnTo.lng);
  }
  return total;
}

/**
 * Local fallback optimizer using Nearest Neighbor + 2-opt refinement.
 * Applies a 1.32x urban road factor for realistic distance & ETA estimates.
 */
export function optimizeStopsNearestNeighbor(
  origin: GeoPoint,
  stops: OptimizableStop[],
  options?: {
    travelMode?: 'TWO_WHEELER' | 'BICYCLE' | 'DRIVE';
    returnTo?: GeoPoint;
  }
): {
  orderedStops: OptimizedStopResult[];
  totalDistanceMeters: number;
  totalDurationSeconds: number;
  polylinePoints: GeoPoint[];
  encodedPolyline: string;
} {
  const mode = options?.travelMode ?? 'TWO_WHEELER';
  const ROAD_FACTOR = 1.32;

  const validStops = stops.filter((s) => isValidCoord(s.lat, s.lng));
  const invalidStops = stops.filter((s) => !isValidCoord(s.lat, s.lng));

  // Step 1: Greedy Nearest Neighbor
  const remaining = [...validStops];
  const ordered: OptimizableStop[] = [];
  let cursor: GeoPoint = { lat: origin.lat, lng: origin.lng };

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineMeters(
        cursor.lat,
        cursor.lng,
        remaining[i].lat,
        remaining[i].lng
      );
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const [next] = remaining.splice(bestIdx, 1);
    ordered.push(next);
    cursor = next;
  }

  // Step 2: 2-opt refinement to untangle crossing routes (fast for <= 25 stops)
  if (ordered.length >= 3) {
    let improved = true;
    let iterations = 0;
    let currentDist = routePathLengthMeters(origin, ordered, options?.returnTo);
    while (improved && iterations < 50) {
      improved = false;
      iterations++;
      for (let i = 0; i < ordered.length - 1; i++) {
        for (let k = i + 1; k < ordered.length; k++) {
          const candidate = [
            ...ordered.slice(0, i),
            ...ordered.slice(i, k + 1).reverse(),
            ...ordered.slice(k + 1),
          ];
          const candDist = routePathLengthMeters(origin, candidate, options?.returnTo);
          if (candDist + 5 < currentDist) {
            ordered.splice(0, ordered.length, ...candidate);
            currentDist = candDist;
            improved = true;
          }
        }
      }
    }
  }

  // Step 3: Build leg metrics & polyline points
  let cumulativeSeconds = 0;
  let totalDistanceMeters = 0;
  let prev: GeoPoint = origin;
  const polylinePoints: GeoPoint[] = [{ lat: origin.lat, lng: origin.lng }];

  const orderedStops: OptimizedStopResult[] = ordered.map((stop, idx) => {
    const airMeters = haversineMeters(prev.lat, prev.lng, stop.lat, stop.lng);
    const roadMeters = Math.round(airMeters * ROAD_FACTOR);
    const legSeconds = estimateTravelSeconds(roadMeters, mode);
    cumulativeSeconds += legSeconds;
    totalDistanceMeters += roadMeters;
    prev = stop;
    polylinePoints.push({ lat: stop.lat, lng: stop.lng });

    return {
      orderId: stop.orderId,
      serial: idx + 1,
      legDistanceMeters: roadMeters,
      legDurationSeconds: legSeconds,
      cumulativeDurationSeconds: cumulativeSeconds,
    };
  });

  for (const invalid of invalidStops) {
    orderedStops.push({
      orderId: invalid.orderId,
      serial: orderedStops.length + 1,
      legDistanceMeters: 0,
      legDurationSeconds: 0,
      cumulativeDurationSeconds: cumulativeSeconds,
    });
  }

  return {
    orderedStops,
    totalDistanceMeters,
    totalDurationSeconds: cumulativeSeconds,
    polylinePoints,
    encodedPolyline: encodePolyline(polylinePoints),
  };
}

function encodeSignedNumber(num: number): string {
  let sgnNum = num << 1;
  if (num < 0) sgnNum = ~sgnNum;
  let encoded = '';
  while (sgnNum >= 0x20) {
    encoded += String.fromCharCode((0x20 | (sgnNum & 0x1f)) + 63);
    sgnNum >>= 5;
  }
  encoded += String.fromCharCode(sgnNum + 63);
  return encoded;
}

/** Encodes a list of coordinates into Google's Encoded Polyline Algorithm format. */
export function encodePolyline(points: GeoPoint[]): string {
  if (points.length === 0) return '';
  let lastLat = 0;
  let lastLng = 0;
  let result = '';
  for (const pt of points) {
    const latE5 = Math.round(pt.lat * 1e5);
    const lngE5 = Math.round(pt.lng * 1e5);
    result += encodeSignedNumber(latE5 - lastLat);
    result += encodeSignedNumber(lngE5 - lastLng);
    lastLat = latE5;
    lastLng = lngE5;
  }
  return result;
}

/**
 * Parses coordinates from plain "lat, lng" input or common Google Maps URL formats.
 */
export function parseCoordsOrMapsUrl(raw: string): GeoPoint | null {
  const input = raw.trim();
  if (!input) return null;

  // Format 1: !3dLAT!4dLNG (place URLs)
  const bangMatch = input.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  if (bangMatch) {
    const lat = Number(bangMatch[1]);
    const lng = Number(bangMatch[2]);
    if (isValidCoord(lat, lng)) {
      return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    }
  }

  // Format 2: @LAT,LNG (viewport / pin URLs)
  const atMatch = input.match(/@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidCoord(lat, lng)) {
      return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    }
  }

  // Format 3: ?q=LAT,LNG or ?ll=LAT,LNG or destination=LAT,LNG
  const queryMatch = input.match(
    /[?&](?:q|ll|query|destination|origin)=(-?\d{1,2}(?:\.\d+)?)\s*(?:,|%2C)\s*(-?\d{1,3}(?:\.\d+)?)/i
  );
  if (queryMatch) {
    const lat = Number(queryMatch[1]);
    const lng = Number(queryMatch[2]);
    if (isValidCoord(lat, lng)) {
      return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    }
  }

  // Format 4: Direct "22.8022, 89.5340" or "22.8022 89.5340"
  const plainMatch = input.match(
    /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/
  );
  if (plainMatch) {
    const lat = Number(plainMatch[1]);
    const lng = Number(plainMatch[2]);
    if (isValidCoord(lat, lng)) {
      return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    }
  }

  return null;
}

export function buildGoogleMapsPinUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

/** Builds a turn-by-turn single or multi-stop Google Maps navigation URL. */
export function buildGoogleMapsDirectionsUrl(
  origin: GeoPoint | null,
  stops: GeoPoint[],
  travelMode: 'TWO_WHEELER' | 'BICYCLE' | 'DRIVE' = 'TWO_WHEELER'
): string {
  const validStops = stops.filter((s) => isValidCoord(s.lat, s.lng));
  if (validStops.length === 0) return 'https://www.google.com/maps';

  const mode = travelMode === 'BICYCLE' ? 'bicycling' : 'driving';
  const destination = validStops[validStops.length - 1];
  const waypoints = validStops.slice(0, -1).slice(0, 9);

  const params = new URLSearchParams({
    api: '1',
    destination: `${destination.lat.toFixed(6)},${destination.lng.toFixed(6)}`,
    travelmode: mode,
  });

  if (origin && isValidCoord(origin.lat, origin.lng)) {
    params.set('origin', `${origin.lat.toFixed(6)},${origin.lng.toFixed(6)}`);
  }

  if (waypoints.length > 0) {
    params.set(
      'waypoints',
      waypoints.map((w) => `${w.lat.toFixed(6)},${w.lng.toFixed(6)}`).join('|')
    );
  }

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function formatDistance(meters: number, lang: 'en' | 'bn' = 'en'): string {
  if (!Number.isFinite(meters) || meters <= 0) return lang === 'bn' ? '০ মি' : '0 m';
  if (meters < 1000) {
    const val = Math.round(meters);
    return lang === 'bn' ? `${val} মি` : `${val} m`;
  }
  const km = (meters / 1000).toFixed(1);
  return lang === 'bn' ? `${km} কিমি` : `${km} km`;
}

export function formatDuration(seconds: number, lang: 'en' | 'bn' = 'en'): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return lang === 'bn' ? '১ মি.' : '1 min';
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return lang === 'bn' ? `${mins} মি.` : `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return lang === 'bn' ? `${h} ঘ ${m} মি` : `${h}h ${m}m`;
}

export function formatRelativeTime(iso?: string, lang: 'en' | 'bn' = 'en'): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 45) return lang === 'bn' ? 'এইমাত্র' : 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return lang === 'bn' ? `${diffMin} মি. আগে` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return lang === 'bn' ? `${diffHr} ঘ. আগে` : `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return lang === 'bn' ? `${diffDay} দিন আগে` : `${diffDay}d ago`;
}

export function isGpsStale(iso?: string, maxAgeMinutes = 5): boolean {
  if (!iso) return true;
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return true;
  return Date.now() - ts > maxAgeMinutes * 60_000;
}
