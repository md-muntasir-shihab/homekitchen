import { NextResponse } from 'next/server';
import { isValidCoord, optimizeStopsNearestNeighbor } from '@/lib/geo';
import { requireRiderSession } from '@/lib/server/guards';
import { getServerRoutesApiKey } from '@/lib/server/maps';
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
  try {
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
  } catch (err) {
    return {
      ok: false,
      status: 0,
      quotaExceeded: false,
      route: null,
      errorText: err instanceof Error ? err.message : 'Network error calling Routes API',
    };
  }
}

export async function POST(req: Request) {
  await ensureStoreLoaded();
  const auth = await requireRiderSession(req);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json().catch(() => ({}));
    const store = getStore();
    const riderId = auth.session.riderId;
    const rider = store.riders.find((r) => r.id === riderId) ?? null;

    const activeOrders = store.orders
      .filter(
        (o) =>
          o.assignedRiderId === riderId &&
          (o.orderStatus === 'out_for_delivery' || o.orderStatus === 'packed')
      )
      .slice(0, 25);

    const rawLat = Number(body.originLat);
    const rawLng = Number(body.originLng);
    const hasCustomOrigin = isValidCoord(rawLat, rawLng);

    const savedLoc = rider?.liveLocation;
    const hasSavedOrigin =
      !hasCustomOrigin && Boolean(savedLoc && isValidCoord(savedLoc.lat, savedLoc.lng));

    const originLat = hasCustomOrigin
      ? rawLat
      : hasSavedOrigin
        ? savedLoc!.lat
        : store.brand.baseLat;
    const originLng = hasCustomOrigin
      ? rawLng
      : hasSavedOrigin
        ? savedLoc!.lng
        : store.brand.baseLng;
    const originSource: 'gps' | 'manual' | 'kitchen' =
      hasCustomOrigin
        ? body.originSource === 'manual'
          ? 'manual'
          : 'gps'
        : hasSavedOrigin
          ? 'gps'
          : 'kitchen';

    const requestedMode: SupportedTravelMode = VALID_MODES.includes(body.travelMode)
      ? body.travelMode
      : 'TWO_WHEELER';

    if (activeOrders.length === 0) {
      return NextResponse.json(
        {
          orderedStops: [],
          totalDistanceMeters: 0,
          totalDurationSeconds: 0,
          encodedPolyline: '',
          travelModeUsed: requestedMode,
          source: 'estimated_local',
          quotaExceeded: false,
          origin: {
            lat: originLat,
            lng: originLng,
            source: originSource,
          },
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const buildLocalFallback = (opts: { notice?: string; quotaExceeded?: boolean }) => {
      const local = optimizeStopsNearestNeighbor(
        { lat: originLat, lng: originLng },
        activeOrders.map((o) => ({ orderId: o.id, lat: o.lat, lng: o.lng })),
        {
          travelMode: requestedMode,
          returnTo:
            activeOrders.length > 1
              ? { lat: store.brand.baseLat, lng: store.brand.baseLng }
              : undefined,
        }
      );

      return NextResponse.json(
        {
          orderedStops: local.orderedStops,
          totalDistanceMeters: local.totalDistanceMeters,
          totalDurationSeconds: local.totalDurationSeconds,
          encodedPolyline: local.encodedPolyline,
          travelModeUsed: requestedMode,
          source: 'estimated_local' as const,
          quotaExceeded: Boolean(opts.quotaExceeded),
          notice: opts.notice,
          origin: {
            lat: originLat,
            lng: originLng,
            source: originSource,
          },
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    };

    const apiKey = getServerRoutesApiKey();
    if (!apiKey) {
      return buildLocalFallback({
        notice: 'Showing fastest estimated stop order (Google Routes API key not configured).',
      });
    }

    const validForGoogle = activeOrders.every((o) => isValidCoord(o.lat, o.lng));
    if (!validForGoogle) {
      return buildLocalFallback({
        notice: 'Some orders are missing valid map pins — showing best estimated stop order.',
      });
    }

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
        return buildLocalFallback({
          quotaExceeded: true,
          notice: 'Google Routes quota reached — showing estimated direct route.',
        });
      }

      if (!res.ok && modeUsed !== 'DRIVE' && res.status !== 403) {
        modeUsed = 'DRIVE';
        res = await callComputeRoutes(apiKey, buildSingleBody('DRIVE'), fieldMask);
        if (res.quotaExceeded) {
          return buildLocalFallback({
            quotaExceeded: true,
            notice: 'Google Routes quota reached — showing estimated direct route.',
          });
        }
      }

      if (!res.ok || !res.route) {
        return buildLocalFallback({
          notice: 'Live traffic route unavailable — showing estimated direct route.',
        });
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
          source: 'google_routes' as const,
          quotaExceeded: false,
          origin: {
            lat: originLat,
            lng: originLng,
            source: originSource,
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
      return buildLocalFallback({
        quotaExceeded: true,
        notice: 'Google Routes quota reached — showing shortest estimated stop order.',
      });
    }

    // Retry with DRIVE when TWO_WHEELER/BICYCLE isn't available in this region
    if (!res.ok && modeUsed !== 'DRIVE' && res.status !== 403) {
      modeUsed = 'DRIVE';
      res = await callComputeRoutes(apiKey, buildMultiBody('DRIVE'), fieldMask);
      if (res.quotaExceeded) {
        return buildLocalFallback({
          quotaExceeded: true,
          notice: 'Google Routes quota reached — showing shortest estimated stop order.',
        });
      }
    }

    if (!res.ok || !res.route) {
      return buildLocalFallback({
        notice: 'Google traffic routing unavailable — showing shortest estimated stop order.',
      });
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
        source: 'google_routes' as const,
        quotaExceeded: false,
        origin: {
          lat: originLat,
          lng: originLng,
          source: originSource,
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
