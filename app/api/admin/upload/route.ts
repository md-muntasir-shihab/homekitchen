import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { requireStaffSession } from '@/lib/server/guards';
import { ensureStoreLoaded } from '@/lib/server/store';
import { isSupabaseConfigured, uploadImageToSupabase } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const UPLOADS_DIR = path.resolve(process.cwd(), '.ghoroa-data', 'uploads');

type DetectedImageType =
  | { ext: 'jpg'; mime: 'image/jpeg' }
  | { ext: 'png'; mime: 'image/png' }
  | { ext: 'webp'; mime: 'image/webp' };

/**
 * Verifies real binary magic bytes — never trusts client filename or MIME header alone.
 * Strictly allows JPEG, PNG, and WebP only (blocks SVG/HTML/JS/PDF/etc.).
 */
function detectImageSignature(buf: Buffer): DetectedImageType | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }

  return null;
}

export async function POST(req: Request) {
  await ensureStoreLoaded();
  const auth = await requireStaffSession(req, ['owner', 'manager']);
  if (!auth.ok) return auth.response;

  try {
    const formData = await req.formData();
    const file = formData.get('file');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Please select an image file to upload.' }, { status: 400 });
    }

    if (file.size <= 0) {
      return NextResponse.json({ error: 'Uploaded file is empty.' }, { status: 400 });
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Image is too large. Maximum allowed size is 5 MB.' },
        { status: 413 }
      );
    }

    const arrayBuf = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    const detected = detectImageSignature(buffer);

    if (!detected) {
      return NextResponse.json(
        { error: 'Unsupported image format. Please upload a valid JPG, PNG, or WebP photo.' },
        { status: 400 }
      );
    }

    const filename = `${crypto.randomUUID()}.${detected.ext}`;

    if (isSupabaseConfigured()) {
      // Production (Vercel): durable object storage in Supabase.
      const uploaded = await uploadImageToSupabase(filename, buffer, detected.mime);
      if (!uploaded) {
        return NextResponse.json(
          { error: 'Could not save uploaded image to storage. Please try again.' },
          { status: 500 }
        );
      }
    } else {
      // Local dev fallback: same `.ghoroa-data/uploads` folder as before.
      if (!fs.existsSync(UPLOADS_DIR)) {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      }
      const targetPath = path.resolve(UPLOADS_DIR, filename);

      // Confinement guard against path traversal
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        return NextResponse.json({ error: 'Invalid upload destination.' }, { status: 400 });
      }

      fs.writeFileSync(targetPath, buffer);
    }

    return NextResponse.json(
      {
        url: `/api/uploads/${filename}`,
        filename,
        size: buffer.length,
        mimeType: detected.mime,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Admin image upload failed:', error);
    return NextResponse.json(
      { error: 'Could not save uploaded image. Please try again.' },
      { status: 500 }
    );
  }
}
