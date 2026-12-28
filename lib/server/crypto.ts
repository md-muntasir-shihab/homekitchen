import crypto from 'crypto';
import type { EncryptedSecretEnvelope } from '@/lib/types';

declare global {
  var _ghoroaCryptoFallbackKey: string | undefined;
}

function resolveMasterSecret(): { secret: string; stable: boolean } {
  const sessionSecret = process.env.GHOROA_SESSION_SECRET?.trim();
  if (sessionSecret && sessionSecret.length >= 16) {
    return { secret: sessionSecret, stable: true };
  }

  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim();
  if (supabaseKey && supabaseKey.length >= 16) {
    return { secret: `ghoroa-int:${supabaseKey}`, stable: true };
  }

  // Local dev fallback only — kept stable for the lifetime of the Node process
  if (!globalThis._ghoroaCryptoFallbackKey) {
    globalThis._ghoroaCryptoFallbackKey = crypto.randomBytes(32).toString('hex');
  }
  return { secret: globalThis._ghoroaCryptoFallbackKey, stable: !process.env.VERCEL };
}

function deriveAesKey(secret: string): Buffer {
  return crypto.createHash('sha256').update(secret, 'utf8').digest();
}

export function hasStableEncryptionKey(): boolean {
  return resolveMasterSecret().stable;
}

export function encryptSecret(plain: string): EncryptedSecretEnvelope {
  const { secret } = resolveMasterSecret();
  const key = deriveAesKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: encrypted.toString('base64'),
  };
}

export function decryptSecret(envelope?: EncryptedSecretEnvelope | null): string | null {
  if (!envelope || envelope.v !== 1 || !envelope.iv || !envelope.tag || !envelope.data) {
    return null;
  }
  try {
    const { secret } = resolveMasterSecret();
    const key = deriveAesKey(secret);
    const iv = Buffer.from(envelope.iv, 'base64');
    const tag = Buffer.from(envelope.tag, 'base64');
    const data = Buffer.from(envelope.data, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function maskKeyHint(plain?: string | null): string {
  const val = String(plain || '').trim();
  if (!val) return '';
  if (val.length <= 6) return '••••';
  return `••••${val.slice(-4)}`;
}
