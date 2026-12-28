import crypto from 'crypto';
import type { StaffRole } from '@/lib/types';
import { getSupabaseAdmin } from './supabase';

export interface StaffSession {
  scope: 'staff';
  userId: string;
  username: string;
  name: string;
  role: StaffRole;
  sv: number;
  exp: number;
}

export interface RiderSession {
  scope: 'rider';
  riderId: string;
  username: string;
  name: string;
  sv: number;
  exp: number;
}

export type AuthSession = StaffSession | RiderSession;

export const LOCKOUT_MAX_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 15 * 60_000; // 15 minutes

const COMMON_WEAK_PASSWORDS = new Set([
  '1234',
  '12345',
  '123456',
  '12345678',
  '123456789',
  '00000000',
  'password',
  'password1',
  'password123',
  'admin123',
  'qwerty12',
  'qwerty123',
  'ghoroa123',
]);

declare global {
  var _ghoroaSessionSecret: string | undefined;
  var _ghoroaSessionWarned: boolean | undefined;
  var _ghoroaRateLimits: Map<string, { count: number; resetAt: number }> | undefined;
}

function getSessionSecret(): string {
  const fromEnv = process.env.GHOROA_SESSION_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 16) return fromEnv;

  if (process.env.VERCEL && !globalThis._ghoroaSessionWarned) {
    globalThis._ghoroaSessionWarned = true;
    console.warn(
      '[Ghoroa Security] GHOROA_SESSION_SECRET is missing or shorter than 16 chars on Vercel. Set a 64-char hex secret so sessions stay valid across serverless cold starts.'
    );
  }

  if (!globalThis._ghoroaSessionSecret) {
    globalThis._ghoroaSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalThis._ghoroaSessionSecret;
}

export function validatePasswordStrength(plain: string): { ok: true } | { ok: false; error: string } {
  const value = String(plain || '');
  if (value.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters long.' };
  }
  if (value.length > 128) {
    return { ok: false, error: 'Password must be 128 characters or fewer.' };
  }
  if (COMMON_WEAK_PASSWORDS.has(value.toLowerCase())) {
    return { ok: false, error: 'That password is too common. Please choose a stronger password.' };
  }
  const hasLetter = /[A-Za-z]/.test(value);
  const hasDigit = /[0-9]/.test(value);
  if (!hasLetter || !hasDigit) {
    return { ok: false, error: 'Password must include both letters and numbers.' };
  }
  return { ok: true };
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(plain: string, storedHash?: string): boolean {
  if (!storedHash || typeof plain !== 'string' || plain.length > 128) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hex] = parts;
  try {
    const derived = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(hex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/**
 * Constant-time check against GHOROA_OWNER_PASSWORD env override when configured.
 * Allows instant rotation of the primary Owner password via Vercel/env secrets.
 */
export function verifyOwnerPasswordEnvOverride(plain: string): boolean {
  const envPass = process.env.GHOROA_OWNER_PASSWORD?.trim();
  if (!envPass || typeof plain !== 'string' || !plain) return false;
  const a = crypto.createHash('sha256').update(plain, 'utf8').digest();
  const b = crypto.createHash('sha256').update(envPass, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

export function signSessionToken(
  payload: Omit<StaffSession, 'exp'> | Omit<RiderSession, 'exp'>
): string {
  const fullPayload = {
    ...payload,
    sv: typeof payload.sv === 'number' && payload.sv >= 0 ? payload.sv : 0,
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12 hours
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): AuthSession | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AuthSession;
    if (!decoded || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null;
    }
    return {
      ...decoded,
      sv: typeof decoded.sv === 'number' && decoded.sv >= 0 ? decoded.sv : 0,
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.get('authorization');
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

export function getClientIp(req: Request): string {
  const vercelFwd = req.headers.get('x-vercel-forwarded-for');
  if (vercelFwd) {
    return vercelFwd.split(',')[0].trim().slice(0, 64) || 'unknown-ip';
  }
  const realIp = req.headers.get('x-real-ip');
  if (realIp) {
    return realIp.trim().slice(0, 64) || 'unknown-ip';
  }
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) {
    const parts = fwd
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts[0].slice(0, 64);
  }
  return 'unknown-ip';
}

export function checkRateLimit(
  key: string,
  maxRequests = 8,
  windowMs = 60_000
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  if (!globalThis._ghoroaRateLimits) {
    globalThis._ghoroaRateLimits = new Map();
  }
  const map = globalThis._ghoroaRateLimits;
  const now = Date.now();

  // Periodic cleanup to avoid unbounded memory growth
  if (map.size > 500) {
    for (const [k, v] of map.entries()) {
      if (v.resetAt <= now) map.delete(k);
    }
  }

  const entry = map.get(key);
  if (!entry || entry.resetAt <= now) {
    map.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxRequests - 1, retryAfterSec: Math.ceil(windowMs / 1000) };
  }

  if (entry.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - entry.count),
    retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
  };
}

/**
 * Distributed rate limiter for Vercel serverless:
 * Uses Supabase atomic Postgres RPC (`increment_rate_limit`) when configured,
 * and gracefully falls back to bounded in-memory limiting in local dev or RPC absence.
 */
export async function checkRateLimitAsync(
  key: string,
  maxRequests = 8,
  windowMs = 60_000
): Promise<{ allowed: boolean; remaining: number; retryAfterSec: number }> {
  const safeKey = crypto.createHash('sha256').update(key).digest('hex').slice(0, 48);
  const supabase = getSupabaseAdmin();

  if (supabase) {
    try {
      const { data, error } = await supabase.rpc('increment_rate_limit', {
        p_key: safeKey,
        p_max: maxRequests,
        p_window_ms: windowMs,
      });
      if (!error && Array.isArray(data) && data.length > 0) {
        const row = data[0] as {
          allowed?: boolean;
          remaining?: number;
          retry_after_sec?: number;
        };
        return {
          allowed: Boolean(row.allowed),
          remaining: Math.max(0, Number(row.remaining) || 0),
          retryAfterSec: Math.max(1, Number(row.retry_after_sec) || Math.ceil(windowMs / 1000)),
        };
      }
    } catch {
      // Fallback to in-memory limiter if RPC is unavailable (e.g. before schema.sql re-run)
    }
  }

  return checkRateLimit(safeKey, maxRequests, windowMs);
}

export function isAccountLocked(lockedUntilIso?: string): {
  locked: boolean;
  retryAfterMinutes: number;
} {
  if (!lockedUntilIso) return { locked: false, retryAfterMinutes: 0 };
  const ms = Date.parse(lockedUntilIso);
  if (!Number.isFinite(ms) || ms <= Date.now()) {
    return { locked: false, retryAfterMinutes: 0 };
  }
  return {
    locked: true,
    retryAfterMinutes: Math.max(1, Math.ceil((ms - Date.now()) / 60_000)),
  };
}
