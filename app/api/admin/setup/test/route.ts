import { NextResponse } from 'next/server';
import { checkRateLimitAsync } from '@/lib/server/auth';
import { requireStaffSession } from '@/lib/server/guards';
import { getMapsKeySources, getServerRoutesApiKey } from '@/lib/server/maps';
import { checkStoreHealth, ensureStoreLoaded, getStore } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  await ensureStoreLoaded();
  const auth = await requireStaffSession(req, ['owner']);
  if (!auth.ok) return auth.response;

  const allowed = await checkRateLimitAsync(`admin-setup-test:${auth.session.userId}`, 15, 60_000);
  if (!allowed) {
    return NextResponse.json(
      { error: 'Too many test requests. Please wait a minute.' },
      { status: 429 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const target = String(body?.target || '').trim();
  const start = Date.now();

  if (target === 'database') {
    const storage = await checkStoreHealth();
    const latencyMs = Date.now() - start;
    return NextResponse.json(
      {
        target: 'database',
        ok: storage.reachable,
        latencyMs,
        mode: storage.mode,
        version: storage.version,
        message: storage.reachable
          ? storage.mode === 'supabase'
            ? `Supabase Postgres connected (v${storage.version ?? '?'}, ${latencyMs} ms).`
            : `Local JSON fallback store healthy (v${storage.version ?? '?'}, ${latencyMs} ms).`
          : `Database check failed: ${storage.error || 'unreachable'}`,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (target === 'maps_config') {
    const sources = getMapsKeySources();
    const latencyMs = Date.now() - start;
    return NextResponse.json(
      {
        target: 'maps_config',
        ok: sources.browserConfigured,
        latencyMs,
        source: sources.browserSource,
        hint: sources.browserHint,
        message: sources.browserConfigured
          ? `Browser Maps JS key ready from ${
              sources.browserSource === 'admin_panel' ? 'Admin Panel override' : 'Environment'
            } (${sources.browserHint}). Check the live preview tile below for domain/referrer auth.`
          : 'No browser Maps JS key configured yet. Add one above or set NEXT_PUBLIC_GOOGLE_MAPS_API_KEY in Vercel.',
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (target === 'routes') {
    const apiKey = getServerRoutesApiKey();
    const sources = getMapsKeySources();
    if (!apiKey) {
      return NextResponse.json(
        {
          target: 'routes',
          ok: false,
          latencyMs: Date.now() - start,
          source: 'missing',
          message:
            'No Google Routes API key configured. Rider routes currently use the built-in local shortest-path estimator.',
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const store = getStore();
    const originLat = store.brand.baseLat || 22.8022;
    const originLng = store.brand.baseLng || 89.534;
    const destLat = originLat + 0.008;
    const destLng = originLng + 0.008;

    try {
      const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
          'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration',
        },
        body: JSON.stringify({
          origin: { location: { latLng: { latitude: originLat, longitude: originLng } } },
          destination: { location: { latLng: { latitude: destLat, longitude: destLng } } },
          travelMode: 'DRIVE',
          routingPreference: 'TRAFFIC_AWARE',
        }),
        cache: 'no-store',
      });
      const latencyMs = Date.now() - start;

      if (!response.ok) {
        const text = (await response.text()).slice(0, 260);
        const isQuota = response.status === 429 || text.includes('RESOURCE_EXHAUSTED');
        const isAuth =
          response.status === 403 ||
          text.includes('API_KEY_HTTP_REFERRER_BLOCKED') ||
          text.includes('PERMISSION_DENIED') ||
          text.includes('API_KEY_INVALID');
        return NextResponse.json(
          {
            target: 'routes',
            ok: false,
            status: response.status,
            latencyMs,
            source: sources.serverSource,
            message: isQuota
              ? `Google Routes quota exceeded (HTTP ${response.status}). Rider panel is falling back to local shortest-path estimates.`
              : isAuth
                ? `Google Routes key rejected (HTTP ${response.status}). Enable Routes API + billing in Google Cloud and remove HTTP referrer restrictions from the server-only key.`
                : `Google Routes test returned HTTP ${response.status}. Rider panel is using local shortest-path estimates.`,
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const json = (await response.json()) as {
        routes?: Array<{ distanceMeters?: number; duration?: string }>;
      };
      const first = json.routes?.[0];
      return NextResponse.json(
        {
          target: 'routes',
          ok: Boolean(first),
          status: 200,
          latencyMs,
          source: sources.serverSource,
          distanceMeters: first?.distanceMeters ?? 0,
          duration: first?.duration ?? '',
          message: first
            ? `Google Routes API v2 healthy (${Math.round(first.distanceMeters ?? 0)} m test route, ${latencyMs} ms, source: ${
                sources.serverSource === 'admin_panel' ? 'Admin Panel' : 'Vercel Env'
              }).`
            : 'Routes API responded 200 but returned no route.',
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    } catch {
      return NextResponse.json(
        {
          target: 'routes',
          ok: false,
          latencyMs: Date.now() - start,
          source: sources.serverSource,
          message: 'Network error while reaching Google Routes API.',
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }

  return NextResponse.json({ error: 'Unknown diagnostic target.' }, { status: 400 });
}
