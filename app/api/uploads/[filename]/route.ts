import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const UPLOADS_DIR = path.resolve(process.cwd(), '.ghoroa-data', 'uploads');
const SAFE_FILENAME_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

const MIME_MAP: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export async function GET(
  _req: Request,
  context: { params: Promise<{ filename: string }> }
) {
  try {
    const { filename } = await context.params;
    const trimmed = String(filename || '').trim().toLowerCase();

    if (!SAFE_FILENAME_REGEX.test(trimmed)) {
      return NextResponse.json({ error: 'File not found.' }, { status: 404 });
    }

    const ext = trimmed.split('.').pop() || '';
    const mime = MIME_MAP[ext];
    if (!mime) {
      return NextResponse.json({ error: 'Unsupported media type.' }, { status: 404 });
    }

    const targetPath = path.resolve(UPLOADS_DIR, trimmed);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      return NextResponse.json({ error: 'Invalid path.' }, { status: 400 });
    }

    if (!fs.existsSync(targetPath)) {
      return NextResponse.json({ error: 'File not found.' }, { status: 404 });
    }

    const bytes = fs.readFileSync(targetPath);
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Content-Length': String(bytes.length),
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'inline',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Unable to load image.' }, { status: 500 });
  }
}
