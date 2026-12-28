import type { MenuUnitType } from './types';

const BANGLA_DIGIT_MAP: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

const ENGLISH_TO_BANGLA_MAP: Record<string, string> = {
  '0': '০',
  '1': '১',
  '2': '২',
  '3': '৩',
  '4': '৪',
  '5': '৫',
  '6': '৬',
  '7': '৭',
  '8': '৮',
  '9': '৯',
};

/**
 * Converts Bangla numerals (০-৯) and common Bangla decimal/separator variants
 * into clean ASCII English numerals.
 */
export function banglaToEnglishDigits(input: string): string {
  if (!input) return '';
  return input
    .replace(/[০-৯]/g, (ch) => BANGLA_DIGIT_MAP[ch] ?? ch)
    .replace(/।/g, '.')
    .replace(/,/g, '')
    .replace(/\s+/g, '');
}

/**
 * Converts English digits (0-9) into Bangla numerals (০-৯).
 */
export function englishToBanglaDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (ch) => ENGLISH_TO_BANGLA_MAP[ch] ?? ch);
}

/**
 * Checks whether a string contains at least one Bangla numeral.
 */
export function hasBanglaDigits(input: string): boolean {
  return /[০-৯]/.test(input);
}

/**
 * Snaps any finite number to the nearest 0.5 increment clamped within [min, max].
 */
export function normalizeHalfStep(val: number, min = 0.5, max = 20): number {
  const safeMin = Math.max(0.5, Math.round(min * 2) / 2);
  const safeMax = Math.max(safeMin, Math.round(max * 2) / 2);
  const snapped = Math.round(val * 2) / 2;
  return Math.min(safeMax, Math.max(safeMin, snapped));
}

/**
 * Normalizes a finite quantity respecting whether 0.5 fractional steps are allowed.
 */
export function normalizeStepQuantity(
  val: number,
  allowHalfStep: boolean,
  min?: number,
  max = 20
): number {
  if (!allowHalfStep) {
    const safeMin = Math.max(1, Math.round(min ?? 1));
    const safeMax = Math.max(safeMin, Math.round(max));
    const snapped = Math.round(val);
    return Math.min(safeMax, Math.max(safeMin, snapped));
  }
  return normalizeHalfStep(val, min ?? 0.5, max);
}

/**
 * Parses a Bangla or English numeric string and normalizes it to a 0.5-step value.
 * Returns null if the string cannot be parsed into a positive finite number.
 */
export function parseHalfStepQuantity(
  raw: string | number,
  min = 0.5,
  max = 20
): number | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return null;
    return normalizeHalfStep(raw, min, max);
  }
  const normalized = banglaToEnglishDigits(raw).replace(/[^0-9.]/g, '');
  if (!normalized || normalized === '.') return null;

  const firstDot = normalized.indexOf('.');
  const cleaned =
    firstDot === -1
      ? normalized
      : normalized.slice(0, firstDot + 1) + normalized.slice(firstDot + 1).replace(/\./g, '');

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return normalizeHalfStep(parsed, min, max);
}

/**
 * Parses raw Bangla or English numeric input strictly according to allowHalfStep.
 * When strict is true, rejects fractional values if allowHalfStep is false instead of snapping.
 */
export function parseQuantityForStep(
  raw: string | number,
  allowHalfStep: boolean,
  min?: number,
  max = 20,
  strict = false
): number | null {
  const effectiveMin = allowHalfStep ? Math.max(0.5, min ?? 0.5) : Math.max(1, Math.ceil(min ?? 1));
  let parsed: number;

  if (typeof raw === 'number') {
    parsed = raw;
  } else {
    const normalized = banglaToEnglishDigits(raw).replace(/[^0-9.]/g, '');
    if (!normalized || normalized === '.') return null;
    const firstDot = normalized.indexOf('.');
    const cleaned =
      firstDot === -1
        ? normalized
        : normalized.slice(0, firstDot + 1) + normalized.slice(firstDot + 1).replace(/\./g, '');
    parsed = Number(cleaned);
  }

  if (!Number.isFinite(parsed) || parsed <= 0) return null;

  if (strict) {
    if (parsed < effectiveMin || parsed > max) return null;
    if (!allowHalfStep && !Number.isInteger(parsed)) return null;
    if (allowHalfStep && Math.abs(parsed * 2 - Math.round(parsed * 2)) > 1e-6) return null;
    return allowHalfStep ? Math.round(parsed * 2) / 2 : Math.round(parsed);
  }

  return normalizeStepQuantity(parsed, allowHalfStep, effectiveMin, max);
}

/**
 * Strictly validates that a numeric quantity is a valid 0.5 increment within bounds.
 */
export function isValidHalfStep(val: number, min = 0.5, max = 20): boolean {
  if (!Number.isFinite(val)) return false;
  if (val < min || val > max) return false;
  return Math.abs(val * 2 - Math.round(val * 2)) < 1e-6;
}

/**
 * Formats a 0.5-step number cleanly (e.g. 1 -> "1", 1.5 -> "1.5", 2.0 -> "2").
 */
export function formatHalfStep(val: number): string {
  const rounded = Math.round(val * 2) / 2;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/**
 * Formats an amount + unit type in both English and Bangla.
 */
export function formatUnitLabel(
  amount: number,
  unitType: MenuUnitType
): { en: string; bn: string } {
  const numEn = formatHalfStep(amount);
  const numBn = englishToBanglaDigits(numEn);

  if (unitType === 'plate') {
    return {
      en: `${numEn} ${amount === 1 ? 'plate' : 'plates'}`,
      bn: `${numBn} প্লেট`,
    };
  }
  if (unitType === 'bowl') {
    return {
      en: `${numEn} ${amount === 1 ? 'bowl' : 'bowls'}`,
      bn: `${numBn} বাটি`,
    };
  }
  if (unitType === 'box') {
    return {
      en: `${numEn} ${amount === 1 ? 'box' : 'boxes'}`,
      bn: `${numBn} বক্স`,
    };
  }
  return {
    en: `${numEn} ${amount === 1 ? 'pc' : 'pcs'}`,
    bn: `${numBn} পিস`,
  };
}

export function getUnitSingularName(unitType: MenuUnitType): { en: string; bn: string } {
  if (unitType === 'plate') return { en: 'Plate', bn: 'প্লেট' };
  if (unitType === 'bowl') return { en: 'Bowl', bn: 'বাটি' };
  if (unitType === 'box') return { en: 'Box', bn: 'বক্স' };
  return { en: 'Piece', bn: 'পিস' };
}

/**
 * Linear pricing: calculates price directly from the 1.0-unit base price.
 */
export function calculateLinearUnitPrice(baseUnitPrice: number, amount: number): number {
  const safeBase = Math.max(0, Number(baseUnitPrice) || 0);
  const safeAmount = Math.max(0.5, Math.round(amount * 2) / 2);
  return Math.max(0, Math.round(safeBase * safeAmount));
}

/**
 * Formats currency in BDT (৳) with clean comma grouping.
 */
export function formatTaka(amount: number, lang: 'en' | 'bn' = 'en'): string {
  const safe = Math.round(Number(amount) || 0);
  const sign = safe < 0 ? '-' : '';
  const formatted = `${sign}${String(Math.abs(safe)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
  return lang === 'bn' ? `৳${englishToBanglaDigits(formatted)}` : `৳${formatted}`;
}

/**
 * Normalizes a Bangladeshi phone number typed in either Bangla or English digits.
 */
export function normalizeBdPhone(raw: string): string {
  return banglaToEnglishDigits(raw).replace(/[^0-9]/g, '').slice(0, 11);
}

/**
 * Parses a decimal or integer currency/quantity input supporting Bangla digits,
 * spaces, and thousands commas without inflating fractional values.
 */
export function parseBanglaNumber(raw: string | number, fallback = 0): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : fallback;
  const normalized = banglaToEnglishDigits(raw);
  if (!normalized) return fallback;
  const isNegative = normalized.startsWith('-');
  const unsigned = normalized.replace(/[^0-9.]/g, '');
  if (!unsigned || unsigned === '.') return fallback;
  const firstDot = unsigned.indexOf('.');
  const cleaned =
    firstDot === -1
      ? unsigned
      : unsigned.slice(0, firstDot + 1) + unsigned.slice(firstDot + 1).replace(/\./g, '');
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return fallback;
  return isNegative ? -parsed : parsed;
}

/**
 * Parses an integer currency/count input supporting Bangla digits, thousands commas,
 * and decimal strings (e.g. "150.50" -> 150, "1,500" -> 1500).
 */
export function parseBanglaInt(raw: string | number, fallback = 0): number {
  const parsed = parseBanglaNumber(raw, Number.NaN);
  return Number.isFinite(parsed) ? Math.floor(parsed) : fallback;
}

/**
 * Validates admin-editable image URLs to allow only safe relative paths or https:// URLs.
 */
export function sanitizeImageUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Reject malformed or dangerous schemes
  }
  return '';
}
