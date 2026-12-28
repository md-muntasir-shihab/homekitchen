import { NextResponse } from 'next/server';
import { evaluatePromoCode, getStore, ensureStoreLoaded } from '@/lib/server/store';
import { normalizeBdPhone, parseBanglaInt } from '@/lib/numerals';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  await ensureStoreLoaded();
  const { searchParams } = new URL(req.url);
  const code = String(searchParams.get('code') || '').trim().toUpperCase();
  const subtotal = Math.max(0, parseBanglaInt(searchParams.get('subtotal') || '0', 0));
  const phone = normalizeBdPhone(String(searchParams.get('phone') || '').trim());

  const store = getStore();
  const result = evaluatePromoCode(store, code, subtotal, phone);
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
  }

  return NextResponse.json(
    {
      ok: true,
      code: result.promo.code,
      descriptionEn: result.promo.descriptionEn,
      descriptionBn: result.promo.descriptionBn,
      discountType: result.promo.discountType,
      discountValue: result.promo.discountValue,
      discountAmount: result.discountAmount,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
