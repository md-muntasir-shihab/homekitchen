import { NextResponse } from 'next/server';
import { requireRiderSession } from '@/lib/server/guards';
import { getStore, ensureStoreLoaded } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

type SupportedTravelMode = 'TWO_WHEELER' | 'DRIVE' | 'BICYCLE';

const VALID_MODES: SupportedTravelMode[] = ['TWO_WHEELER', 'DRIVE', 'BICYCLE'];

interface RoutesApiLeg {
  distanceMeters?: number;
  duration?: string;
}

interface RoutesApiRoute {
  distanceMeters?: number;
  duration?: string;
  optimizedIntermediateWaypointIndex?: number[];
  legs?: RoutesApiLeg[];
  polyline?: {
    encodedPolyline?: string;
  };
}

function parseDurationSeconds(dur?: string): number {
  if (!dur) return 0;
  const match = String(dur).match(/^(\d+(?:\.\d+)?)s$/);
  return match ? Math.round(Number(match[1])) : 0;
}

async function callComputeRoutes(
  apiKey: string,
  body: Record<string, unknown>,
  fieldMask: string
): Promise<{
  ok: boolean;
  status: number;
  quotaExceeded: boolean;
  route: RoutesApiRoute | null;
  errorText?: string;
}> {
  const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
      'X-Goog-FieldMask': fieldMask,
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  });

  if (!response.ok) {
    const errorText = await response.text();
    const quotaExceeded =
      response.status === 429 || errorText.includes('RESOURCE_EXHAUSTED');
    return {
      ok: false,
      status: response.status,
      quotaExceeded,
      route: null,
      errorText: errorText.slice(0, 300),
    };
  }

  const json = (await response.json()) as { routes?: RoutesApiRoute[] };
  const route = Array.isArray(json.routes) && json.routes.length > 0 ? json.routes[0] : null;
  return { ok: Boolean(route), status: 200, quotaExceeded: false, route };
}

export async function POST(req: Request) {
  await ensureStoreLoaded();
  const auth = await requireRiderSession(req);
  if (!auth.ok) return auth.response;

  const apiKey = (
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();

  if (!apiKey) {
    return NextResponse.json(
      { error: 'Google Maps API key is not configured on the server.' },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();
    const store = getStore();
    const riderId = auth.session.riderId;

    const activeOrders = store.orders
      .filter(
        (o) =>
          o.assignedRiderId === riderId &&
          (o.orderStatus === 'out_for_delivery' || o.orderStatus === 'packed')
      )
      .slice(0, 25);

    if (activeOrders.length === 0) {
      return NextResponse.json({
        orderedStops: [],
        totalDistanceMeters: 0,
        totalDurationSeconds: 0,
        encodedPolyline: '',
        travelModeUsed: 'TWO_WHEELER',
        origin: {
          lat: store.brand.baseLat,
          lng: store.brand.baseLng,
          source: 'kitchen',
        },
      });
    }

    const rawLat = Number(body.originLat);
    const rawLng = Number(body.originLng);
    const hasCustomOrigin =
      Number.isFinite(rawLat) &&
      Number.isFinite(rawLng) &&
      rawLat >= 20 &&
      rawLat <= 27 &&
      rawLng >= 88 &&
      rawLng <= 93;

    const originLat = hasCustomOrigin ? rawLat : store.brand.baseLat;
    const originLng = hasCustomOrigin ? rawLng : store.brand.baseLng;
    const requestedMode: SupportedTravelMode = VALID_MODES.includes(body.travelMode)
      ? body.travelMode
      : 'TWO_WHEELER';

    const makeWaypoint = (lat: number, lng: number) => ({
      location: {
        latLng: { latitude: lat, longitude: lng },
      },
    });

    // Single active stop: direct route without intermediate optimization
    if (activeOrders.length === 1) {
      const stop = activeOrders[0];
      const fieldMask =
        'routes.duration,routes.distanceMeters,routes.legs.distanceMeters,routes.legs.duration,routes.polyline.encodedPolyline';

      const buildSingleBody = (mode: SupportedTravelMode) => ({
        origin: makeWaypoint(originLat, originLng),
        destination: makeWaypoint(stop.lat, stop.lng),
        travelMode: mode,
        ...(mode === 'DRIVE' || mode === 'TWO_WHEELER'
          ? { routingPreference: 'TRAFFIC_AWARE' }
          : {}),
      });

      let modeUsed: SupportedTravelMode = requestedMode;
      let res = await callComputeRoutes(apiKey, buildSingleBody(modeUsed), fieldMask);

      if (res.quotaExceeded) {
        return NextResponse.json(
          { error: 'Google Maps route quota exceeded.', quotaExceeded: true },
          { status: 429 }
        );
      }

      if (!res.ok && modeUsed !== 'DRIVE' && res.status !== 403) {
        modeUsed = 'DRIVE';
        res = await callComputeRoutes(apiKey, buildSingleBody('DRIVE'), fieldMask);
        if (res.quotaExceeded) {
          return NextResponse.json(
            { error: 'Google Maps route quota exceeded.', quotaExceeded: true },
            { status: 429 }
          );
        }
      }

      if (!res.ok || !res.route) {
        return NextResponse.json(
          { error: 'Could not compute route with Google Maps Routes API.' },
          { status: 502 }
        );
      }

      const leg = res.route.legs?.[0];
      const dist = leg?.distanceMeters ?? res.route.distanceMeters ?? 0;
      const dur = parseDurationSeconds(leg?.duration ?? res.route.duration);

      return NextResponse.json(
        {
          orderedStops: [
            {
              orderId: stop.id,
              serial: 1,
              legDistanceMeters: dist,
              legDurationSeconds: dur,
              cumulativeDurationSeconds: dur,
            },
          ],
          totalDistanceMeters: dist,
          totalDurationSeconds: dur,
          encodedPolyline: res.route.polyline?.encodedPolyline ?? '',
          travelModeUsed: modeUsed,
          origin: {
            lat: originLat,
            lng: originLng,
            source: hasCustomOrigin ? 'gps' : 'kitchen',
          },
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // Multiple active stops: optimize ALL active stops as intermediates with return-to-kitchen destination
    const fieldMask =
      'routes.duration,routes.distanceMeters,routes.optimizedIntermediateWaypointIndex,routes.legs.distanceMeters,routes.legs.duration,routes.polyline.encodedPolyline';

    const buildMultiBody = (mode: SupportedTravelMode) => ({
      origin: makeWaypoint(originLat, originLng),
      destination: makeWaypoint(store.brand.baseLat, store.brand.baseLng),
      intermediates: activeOrders.map((ord) => makeWaypoint(ord.lat, ord.lng)),
      travelMode: mode,
      ...(mode === 'DRIVE' || mode === 'TWO_WHEELER'
        ? { routingPreference: 'TRAFFIC_AWARE' }
        : {}),
      optimizeWaypointOrder: true,
    });

    let modeUsed: SupportedTravelMode = requestedMode;
    let res = await callComputeRoutes(apiKey, buildMultiBody(modeUsed), fieldMask);

    if (res.quotaExceeded) {
      return NextResponse.json(
        { error: 'Google Maps route quota exceeded.', quotaExceeded: true },
        { status: 429 }
      );
    }

    // Fallback to DRIVE only if TWO_WHEELER/BICYCLE is unavailable in this region (never retry 429/403)
    if (!res.ok && modeUsed !== 'DRIVE' && res.status !== 403) {
      modeUsed = 'DRIVE';
      res = await callComputeRoutes(apiKey, buildMultiBody('DRIVE'), fieldMask);
      if (res.quotaExceeded) {
        return NextResponse.json(
          { error: 'Google Maps route quota exceeded.', quotaExceeded: true },
          { status: 429 }
        );
      }
    }

    if (!res.ok || !res.route) {
      return NextResponse.json(
        { error: 'Unable to optimize delivery route right now.' },
        { status: 502 }
      );
    }

    const optimizedIndices =
      Array.isArray(res.route.optimizedIntermediateWaypointIndex) &&
      res.route.optimizedIntermediateWaypointIndex.length === activeOrders.length
        ? res.route.optimizedIntermediateWaypointIndex
        : activeOrders.map((_, idx) => idx);

    const legs = res.route.legs ?? [];
    let cumulativeSeconds = 0;
    let deliveryDistanceMeters = 0;
    let deliveryDurationSeconds = 0;

    const orderedStops = optimizedIndices.map((origIdx, seqIdx) => {
      const ord = activeOrders[origIdx];
      const leg = legs[seqIdx];
      const legDist = leg?.distanceMeters ?? 0;
      const legDur = parseDurationSeconds(leg?.duration);
      cumulativeSeconds += legDur;
      deliveryDistanceMeters += legDist;
      deliveryDurationSeconds += legDur;

      return {
        orderId: ord.id,
        serial: seqIdx + 1,
        legDistanceMeters: legDist,
        legDurationSeconds: legDur,
        cumulativeDurationSeconds: cumulativeSeconds,
      };
    });

    return NextResponse.json(
      {
        orderedStops,
        totalDistanceMeters: deliveryDistanceMeters,
        totalDurationSeconds: deliveryDurationSeconds,
        encodedPolyline: res.route.polyline?.encodedPolyline ?? '',
        travelModeUsed: modeUsed,
        origin: {
          lat: originLat,
          lng: originLng,
          source: hasCustomOrigin ? 'gps' : 'kitchen',
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Route optimization failed:', error);
    return NextResponse.json(
      { error: 'Failed to optimize delivery route.' },
      { status: 500 }
    );
  }
}
