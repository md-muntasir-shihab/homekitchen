'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  MapPin,
  Minus,
  Navigation,
  Plus,
  RotateCcw,
  ShoppingBag,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  banglaToEnglishDigits,
  calculateLinearUnitPrice,
  englishToBanglaDigits,
  formatHalfStep,
  formatTaka,
  formatUnitLabel,
  getUnitSingularName,
  normalizeBdPhone,
  normalizeStepQuantity,
  parseBanglaInt,
  parseQuantityForStep,
} from '@/lib/numerals';
import { COPY, type Lang } from '@/lib/i18n';
import {
  BD_PHONE_REGEX,
  DELIVERY_NOTE_PRESETS_BN,
  DELIVERY_NOTE_PRESETS_EN,
  type BrandConfig,
  type DeliveryZone,
  type MealSlot,
  type MenuItem,
  type MfsProvider,
  type OrderRecord,
  type PhoneRiskResponse,
  type PublicPromoSummary,
} from '@/lib/types';
import DeliveryPinPicker from '@/components/maps/DeliveryPinPicker';
import { downloadOrderInvoicePng } from '@/lib/invoice-png';
import { LAST_ORDER_STORAGE_KEY } from '@/components/track/OrderTrackClient';
import { useCart } from './CartProvider';

export const CHECKOUT_PROFILE_STORAGE_KEY = 'ghoroa_checkout_profile_v1';

interface SavedCheckoutProfile {
  customerPhone?: string;
  customerName?: string;
  zoneCode?: string;
  messAddress?: string;
  floorRoom?: string;
  deliveryNote?: string;
  lat?: number;
  lng?: number;
}

function readSavedProfile(): SavedCheckoutProfile {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CHECKOUT_PROFILE_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as SavedCheckoutProfile;
    }
    const lastRaw = window.localStorage.getItem(LAST_ORDER_STORAGE_KEY);
    if (lastRaw) {
      const last = JSON.parse(lastRaw) as { phone?: string };
      if (last?.phone) return { customerPhone: last.phone };
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

export interface CartLine {
  key: string;
  menuItem: MenuItem;
  portion: number;
  quantity: number;
}

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  mapsApiKey: string;
  brand: BrandConfig;
  zones: DeliveryZone[];
  activeSlot: MealSlot | null;
  slotOpen?: boolean;
  menuItems?: MenuItem[];
  activePromos?: PublicPromoSummary[];
  cart: CartLine[];
  onUpdatePortion: (key: string, nextPortion: number) => void;
  onRemoveLine: (key: string) => void;
  onClearCart: () => void;
  onOrderSuccess: (order: OrderRecord) => void;
}

export default function CartDrawer({
  open,
  onClose,
  lang,
  mapsApiKey,
  brand,
  zones,
  activeSlot,
  slotOpen = true,
  menuItems = [],
  activePromos = [],
  cart,
  onUpdatePortion,
  onRemoveLine,
  onClearCart,
  onOrderSuccess,
}: CartDrawerProps) {
  const t = COPY[lang];
  const { addToCart } = useCart();

  const [step, setStep] = useState<'bag' | 'checkout' | 'confirmed'>('bag');
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);

  const [customerPhone, setCustomerPhone] = useState(() => readSavedProfile().customerPhone || '');
  const [customerName, setCustomerName] = useState(() => readSavedProfile().customerName || '');
  const [zoneCode, setZoneCode] = useState(() => readSavedProfile().zoneCode || zones[0]?.code || '');
  const [messAddress, setMessAddress] = useState(() => readSavedProfile().messAddress || '');
  const [floorRoom, setFloorRoom] = useState(() => readSavedProfile().floorRoom || '');
  const [deliveryNote, setDeliveryNote] = useState(() => readSavedProfile().deliveryNote || '');
  const [pinCoords, setPinCoords] = useState<{ lat: number; lng: number }>(() => {
    const saved = readSavedProfile();
    if (typeof saved.lat === 'number' && typeof saved.lng === 'number') {
      return { lat: saved.lat, lng: saved.lng };
    }
    return {
      lat: zones[0]?.sampleLat ?? brand.baseLat,
      lng: zones[0]?.sampleLng ?? brand.baseLng,
    };
  });

  const [phoneCheckState, setPhoneCheckState] = useState<{
    phone: string;
    data: PhoneRiskResponse;
  } | null>(null);

  const [mfsProvider, setMfsProvider] = useState<MfsProvider>('bkash');
  const [mfsSenderNumber, setMfsSenderNumber] = useState('');
  const [mfsTrxId, setMfsTrxId] = useState('');
  const [advancePaidInput, setAdvancePaidInput] = useState('');
  const [copiedAccount, setCopiedAccount] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [downloadingInvoice, setDownloadingInvoice] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [portionDrafts, setPortionDrafts] = useState<Record<string, string>>({});

  // Promo Code State
  const [promoInput, setPromoInput] = useState('');
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    discountType: 'fixed' | 'percent';
    discountValue: number;
    maxDiscount?: number;
    discountAmount: number;
    descriptionEn: string;
    descriptionBn: string;
  } | null>(null);

  // Lock body scroll while drawer is open
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const effectiveZoneCode = zones.some((z) => z.code === zoneCode)
    ? zoneCode
    : (zones[0]?.code ?? '');

  const selectedZone = useMemo(
    () => zones.find((z) => z.code === effectiveZoneCode) ?? zones[0] ?? null,
    [zones, effectiveZoneCode]
  );

  const normalizedPhone = normalizeBdPhone(customerPhone);
  const phoneCheck =
    BD_PHONE_REGEX.test(normalizedPhone) && phoneCheckState?.phone === normalizedPhone
      ? phoneCheckState.data
      : null;

  useEffect(() => {
    if (!BD_PHONE_REGEX.test(normalizedPhone)) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/public/phone-check?phone=${encodeURIComponent(normalizedPhone)}`);
        if (!res.ok || !active) return;
        const data: PhoneRiskResponse = await res.json();
        if (active) {
          setPhoneCheckState({ phone: normalizedPhone, data });
          if (data.lastCompletedOrder) {
            if (data.lastCompletedOrder.customerName && !customerName.trim()) {
              setCustomerName(data.lastCompletedOrder.customerName);
            }
            if (!messAddress.trim()) {
              setZoneCode(data.lastCompletedOrder.zoneCode);
              setMessAddress(data.lastCompletedOrder.messAddress);
              setFloorRoom(data.lastCompletedOrder.floorRoom);
              if (data.lastCompletedOrder.deliveryNote) {
                setDeliveryNote(data.lastCompletedOrder.deliveryNote);
              }
              if (data.lastCompletedOrder.lat && data.lastCompletedOrder.lng) {
                setPinCoords({
                  lat: data.lastCompletedOrder.lat,
                  lng: data.lastCompletedOrder.lng,
                });
              }
            }
          }
        }
      } catch {
        // Ignore transient phone-check failures
      }
    }, 300);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedPhone]);

  // Accurate real-time order accounting matching server engine
  const accounting = useMemo(() => {
    let subtotal = 0;
    let packagingFee = 0;
    let mainBoxes = 0;
    let totalItemCount = 0;
    let itemMandatoryAdvance = 0;

    for (const line of cart) {
      const unitPrice = calculateLinearUnitPrice(line.menuItem.baseUnitPrice, line.portion);
      subtotal += unitPrice * line.quantity;
      packagingFee += line.menuItem.packagingFee * line.quantity;
      totalItemCount += line.quantity;

      const cat = line.menuItem.category;
      if (cat !== 'dal_bhorta' && cat !== 'egg_side') {
        mainBoxes += line.quantity;
      }
      if (line.menuItem.mandatoryAdvance) {
        itemMandatoryAdvance = Math.max(
          itemMandatoryAdvance,
          line.menuItem.mandatoryAdvanceAmount || 50
        );
      }
    }

    const totalBoxes = cart.length === 0 ? 0 : Math.max(1, mainBoxes > 0 ? mainBoxes : totalItemCount);
    const freeMin = selectedZone?.freeDeliveryMinBoxes ?? 3;
    const freeDeliveryApplied = totalBoxes > 0 && freeMin > 0 && totalBoxes >= freeMin;
    const deliveryFee = cart.length === 0 ? 0 : freeDeliveryApplied ? 0 : (selectedZone?.deliveryFee ?? 20);
    let discountAmount = 0;
    if (appliedPromo && subtotal > 0) {
      if (appliedPromo.discountType === 'percent') {
        discountAmount = Math.round((subtotal * appliedPromo.discountValue) / 100);
        if (appliedPromo.maxDiscount && appliedPromo.maxDiscount > 0) {
          discountAmount = Math.min(discountAmount, appliedPromo.maxDiscount);
        }
      } else {
        discountAmount = Math.round(appliedPromo.discountValue);
      }
      discountAmount = Math.max(0, Math.min(subtotal, discountAmount));
    }
    const totalAmount = Math.max(0, subtotal - discountAmount + packagingFee + deliveryFee);
    const boxesToFree = freeMin > 0 ? Math.max(0, freeMin - totalBoxes) : 0;

    let advanceRequired = 0;
    if (cart.length > 0) {
      if (phoneCheck?.forceFullAdvance) {
        advanceRequired = totalAmount;
      } else {
        const policy = brand.advancePolicy;
        if (policy.mode === 'fixed') {
          advanceRequired = Math.min(totalAmount, policy.fixedAdvance);
        } else if (policy.mode === 'threshold_fixed' && totalAmount >= policy.thresholdAmount) {
          advanceRequired = Math.min(totalAmount, policy.fixedAdvance);
        } else if (policy.mode === 'threshold_percent' && totalAmount >= policy.thresholdAmount) {
          advanceRequired = Math.min(
            totalAmount,
            Math.ceil((totalAmount * policy.percentAdvance) / 100)
          );
        }
        if (itemMandatoryAdvance > advanceRequired) {
          advanceRequired = Math.min(totalAmount, itemMandatoryAdvance);
        }
      }
    }

    const advancePaidPreview =
      advanceRequired > 0
        ? Math.min(totalAmount, Math.max(advanceRequired, parseBanglaInt(advancePaidInput, advanceRequired)))
        : 0;
    const codDue = Math.max(0, totalAmount - advancePaidPreview);

    return {
      subtotal,
      discountAmount,
      packagingFee,
      deliveryFee,
      freeDeliveryApplied,
      boxesToFree,
      totalBoxes,
      totalAmount,
      advanceRequired,
      codDue,
    };
  }, [cart, selectedZone, brand.advancePolicy, phoneCheck, advancePaidInput, appliedPromo]);

  const handleApplyPromo = async (codeOverride?: string) => {
    const code = (codeOverride ?? promoInput).trim().toUpperCase();
    if (!code) return;
    setPromoBusy(true);
    setPromoError(null);
    try {
      const qs = new URLSearchParams({
        code,
        subtotal: String(accounting.subtotal),
        phone: normalizeBdPhone(customerPhone),
      });
      const res = await fetch(`/api/public/promo-check?${qs.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setAppliedPromo(null);
        setPromoError(json.error || (lang === 'bn' ? 'কোডটি প্রযোজ্য নয়।' : 'Promo code is not valid.'));
        return;
      }
      const matchedPublic = activePromos.find((p) => p.code.toUpperCase() === code);
      setAppliedPromo({
        code: json.code,
        discountType: json.discountType,
        discountValue: json.discountValue,
        maxDiscount: matchedPublic?.maxDiscount,
        discountAmount: json.discountAmount,
        descriptionEn: json.descriptionEn,
        descriptionBn: json.descriptionBn,
      });
      setPromoInput(json.code);
    } catch {
      setPromoError(lang === 'bn' ? 'যাচাই করা যায়নি।' : 'Could not check promo code.');
    } finally {
      setPromoBusy(false);
    }
  };

  const activeMfsAccounts = useMemo(
    () => brand.mfsAccounts.filter((a) => a.active),
    [brand.mfsAccounts]
  );

  const advanceDisplayValue =
    advancePaidInput !== ''
      ? advancePaidInput
      : accounting.advanceRequired > 0
        ? String(accounting.advanceRequired)
        : '';

  const handleZoneChange = (nextCode: string) => {
    setZoneCode(nextCode);
    const z = zones.find((item) => item.code === nextCode);
    if (z) {
      setPinCoords({ lat: z.sampleLat, lng: z.sampleLng });
    }
  };

  const handleCopyAccount = async (num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopiedAccount(num);
      window.setTimeout(() => setCopiedAccount(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!activeSlot) {
      setErrorMsg(lang === 'bn' ? 'কোনো খাবারের সময় নির্বাচিত নেই।' : 'No meal slot selected.');
      return;
    }
    const cutoffPassed =
      Number.isFinite(Date.parse(activeSlot.cutoffIso)) &&
      Date.parse(activeSlot.cutoffIso) <= Date.now();
    if (!slotOpen || activeSlot.status !== 'open' || cutoffPassed) {
      setErrorMsg(
        lang === 'bn'
          ? 'এই খাবারের ব্যাচের অর্ডার নেওয়ার সময় শেষ হয়ে গেছে।'
          : 'Order cutoff time for this meal slot has passed.'
      );
      return;
    }
    if (cart.length === 0) {
      setErrorMsg(lang === 'bn' ? 'অর্ডার করার আগে ব্যাগে খাবার যোগ করুন।' : 'Please add dishes to your bag first.');
      return;
    }
    if (!BD_PHONE_REGEX.test(normalizedPhone)) {
      setErrorMsg(
        lang === 'bn'
          ? 'সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (যেমন ০১৭XXXXXXXX)।'
          : 'Please enter a valid 11-digit BD mobile number (01XXXXXXXXX).'
      );
      return;
    }
    if (phoneCheck?.blocked) {
      setErrorMsg(phoneCheck.message);
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await fetch('/api/public/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slotId: activeSlot.id,
          customerName: customerName.trim(),
          customerPhone: normalizedPhone,
          zoneCode: effectiveZoneCode,
          messAddress: messAddress.trim(),
          floorRoom: floorRoom.trim(),
          kitchenNote: '',
          deliveryNote: deliveryNote.trim(),
          lat: pinCoords.lat,
          lng: pinCoords.lng,
          idempotencyKey,
          promoCode: appliedPromo?.code || undefined,
          mfsProvider: accounting.advanceRequired > 0 ? mfsProvider : undefined,
          mfsSenderNumber:
            accounting.advanceRequired > 0
              ? normalizeBdPhone(mfsSenderNumber) || mfsSenderNumber.trim()
              : undefined,
          mfsTrxId: accounting.advanceRequired > 0 ? mfsTrxId.trim().toUpperCase() : undefined,
          advancePaid:
            accounting.advanceRequired > 0
              ? parseBanglaInt(advanceDisplayValue, accounting.advanceRequired)
              : 0,
          items: cart.map((line) => ({
            menuItemId: line.menuItem.id,
            pieces: line.portion,
            riceModifierId: '',
            addOnIds: [],
            quantity: line.quantity,
          })),
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || 'Could not submit order. Please try again.');
        return;
      }

      const placedOrder: OrderRecord = json.order;
      setConfirmedOrder(placedOrder);
      setStep('confirmed');
      setMfsTrxId('');
      setDeliveryNote('');
      setAppliedPromo(null);
      setPromoInput('');
      setPromoError(null);
      try {
        window.localStorage.setItem(
          LAST_ORDER_STORAGE_KEY,
          JSON.stringify({
            phone: placedOrder.customerPhone,
            token: placedOrder.boxToken,
            orderId: placedOrder.id,
          })
        );
        window.localStorage.setItem(
          CHECKOUT_PROFILE_STORAGE_KEY,
          JSON.stringify({
            customerPhone: placedOrder.customerPhone,
            customerName: placedOrder.customerName,
            zoneCode: placedOrder.zoneCode,
            messAddress: placedOrder.messAddress,
            floorRoom: placedOrder.floorRoom,
            deliveryNote: placedOrder.deliveryNote || deliveryNote.trim(),
            lat: placedOrder.lat,
            lng: placedOrder.lng,
          } satisfies SavedCheckoutProfile)
        );
      } catch {
        // Ignore private browsing storage restriction
      }
      onOrderSuccess(placedOrder);
      onClearCart();
    } catch {
      setErrorMsg(
        lang === 'bn'
          ? 'নেটওয়ার্ক সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
          : 'Network error while placing order. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseDrawer = () => {
    if (step === 'confirmed') {
      setStep('bag');
      setConfirmedOrder(null);
    }
    onClose();
  };

  const countLabel =
    lang === 'bn' ? englishToBanglaDigits(cart.length) : String(cart.length);
  const notePresets = lang === 'bn' ? DELIVERY_NOTE_PRESETS_BN : DELIVERY_NOTE_PRESETS_EN;

  const reorderLines = useMemo(() => {
    const items = phoneCheck?.lastCompletedOrder?.items;
    if (!items || items.length === 0 || menuItems.length === 0) return [];
    const matched: Array<{ menuItem: MenuItem; pieces: number }> = [];
    for (const it of items) {
      const m = menuItems.find((dish) => dish.id === it.menuItemId && dish.active);
      if (m) {
        matched.push({ menuItem: m, pieces: it.pieces });
      }
    }
    return matched;
  }, [phoneCheck, menuItems]);

  const handleQuickReorder = () => {
    if (reorderLines.length === 0) return;
    onClearCart();
    for (const line of reorderLines) {
      addToCart(line.menuItem, line.pieces);
    }
    setStep('bag');
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={handleCloseDrawer}
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px]"
          />

          {/* Slide-Over Panel */}
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label={t.cartTitle}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            className="relative z-10 w-full max-w-md bg-white h-full shadow-2xl flex flex-col border-l border-slate-200"
          >
            {/* Sticky Drawer Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
              <div className="flex items-center gap-2.5 min-w-0">
                {step === 'checkout' && (
                  <button
                    type="button"
                    onClick={() => {
                      setStep('bag');
                      setErrorMsg(null);
                    }}
                    aria-label={t.backToBag}
                    className="w-9 h-9 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-700 cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                )}
                <div className="min-w-0">
                  <h2
                    className={`text-base font-bold text-slate-900 truncate ${
                      lang === 'bn' ? 'font-bn' : ''
                    }`}
                  >
                    {step === 'confirmed'
                      ? t.orderConfirmedTitle
                      : step === 'checkout'
                        ? t.checkoutHeading
                        : t.cartTitle}
                  </h2>
                  {step === 'bag' && (
                    <p className={`text-xs text-slate-500 ${lang === 'bn' ? 'font-bn' : ''}`}>
                      {t.cartSubtitle(countLabel)}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={handleCloseDrawer}
                aria-label="Close"
                className="w-9 h-9 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 py-5">
              {/* STEP 3: CONFIRMED RECEIPT */}
              {step === 'confirmed' && confirmedOrder ? (
                <motion.div
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="space-y-5"
                >
                  <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-2">
                    <div className="w-12 h-12 rounded-full bg-emerald-700 text-white mx-auto flex items-center justify-center">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <h3 className={`text-lg font-bold text-emerald-950 ${lang === 'bn' ? 'font-bn' : ''}`}>
                      {t.orderConfirmedTitle}
                    </h3>
                    <p className={`text-xs text-emerald-800 leading-relaxed ${lang === 'bn' ? 'font-bn' : ''}`}>
                      {t.orderConfirmedSub}
                    </p>
                    <div className="pt-2">
                      <span className="inline-block px-4 py-1.5 rounded-xl bg-white border border-emerald-200 text-sm font-mono font-bold text-slate-900">
                        {t.boxTokenLabel}: {confirmedOrder.boxToken}
                      </span>
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5 text-xs">
                    {confirmedOrder.items.map((it, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2">
                        <span className={`font-medium text-slate-800 ${lang === 'bn' ? 'font-bn' : ''}`}>
                          {lang === 'bn' ? it.menuItemNameBn : it.menuItemNameEn} (
                          {lang === 'bn' ? it.pieceLabelBn : it.pieceLabelEn})
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          {formatTaka(it.lineTotal, lang)}
                        </span>
                      </div>
                    ))}

                    <div className="pt-2.5 border-t border-slate-200 space-y-1.5">
                      <div className="flex justify-between font-bold text-sm text-slate-900">
                        <span className={lang === 'bn' ? 'font-bn' : ''}>{t.grandTotal}</span>
                        <span className="font-mono tabular-nums">
                          {formatTaka(confirmedOrder.totalAmount, lang)}
                        </span>
                      </div>
                      {confirmedOrder.advancePaid > 0 && (
                        <div className="flex justify-between text-emerald-700">
                          <span className={lang === 'bn' ? 'font-bn' : ''}>{t.advanceDue}</span>
                          <span className="font-mono tabular-nums">
                            {formatTaka(confirmedOrder.advancePaid, lang)}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between text-amber-800 font-semibold">
                        <span className={lang === 'bn' ? 'font-bn' : ''}>{t.codDue}</span>
                        <span className="font-mono tabular-nums">
                          {formatTaka(confirmedOrder.codDue, lang)}
                        </span>
                      </div>
                    </div>

                    {confirmedOrder.deliveryNote && (
                      <div className="pt-2 border-t border-slate-200 text-slate-600 font-bn">
                        <span className="font-semibold text-slate-800">{t.deliveryNoteLabel}: </span>
                        {confirmedOrder.deliveryNote}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <Link
                      href={`/track?phone=${encodeURIComponent(confirmedOrder.customerPhone)}&token=${encodeURIComponent(confirmedOrder.boxToken)}&orderId=${encodeURIComponent(confirmedOrder.id)}`}
                      onClick={handleCloseDrawer}
                      className={`w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                        lang === 'bn' ? 'font-bn' : ''
                      }`}
                    >
                      <Navigation className="w-4 h-4" />
                      <span>{t.trackLiveOrderBtn}</span>
                    </Link>

                    <button
                      type="button"
                      disabled={downloadingInvoice}
                      onClick={async () => {
                        setDownloadingInvoice(true);
                        try {
                          await downloadOrderInvoicePng({
                            order: {
                              id: confirmedOrder.id,
                              boxToken: confirmedOrder.boxToken,
                              slotTitle: activeSlot?.title || confirmedOrder.slotTitle || 'Meal Slot',
                              customerName: confirmedOrder.customerName,
                              customerPhone: confirmedOrder.customerPhone,
                              zoneCode: confirmedOrder.zoneCode,
                              zoneName: selectedZone?.name || confirmedOrder.zoneName || confirmedOrder.zoneCode,
                              messAddress: confirmedOrder.messAddress,
                              floorRoom: confirmedOrder.floorRoom,
                              deliveryNote: confirmedOrder.deliveryNote,
                              lat: confirmedOrder.lat,
                              lng: confirmedOrder.lng,
                              items: confirmedOrder.items,
                              totalBoxes: confirmedOrder.totalBoxes,
                              subtotal: confirmedOrder.subtotal,
                              packagingFee: confirmedOrder.packagingFee,
                              deliveryFee: confirmedOrder.deliveryFee,
                              freeDeliveryApplied: confirmedOrder.freeDeliveryApplied,
                              totalAmount: confirmedOrder.totalAmount,
                              advanceRequired: confirmedOrder.advanceRequired,
                              advancePaid: confirmedOrder.advancePaid,
                              codDue: confirmedOrder.codDue,
                              mfsProvider: confirmedOrder.mfsProvider,
                              mfsTrxId: confirmedOrder.mfsTrxId,
                              paymentStatus: confirmedOrder.paymentStatus,
                              orderStatus: confirmedOrder.orderStatus,
                              placedAt: confirmedOrder.placedAt,
                            },
                            rider: null,
                            brand: {
                              brandName: brand.brandName,
                              brandNameEn: brand.brandNameEn,
                              campusName: brand.campusName,
                              helpline: brand.helpline,
                              accentColor: brand.accentColor,
                              logoUrl: brand.logoUrl,
                              baseLat: brand.baseLat,
                              baseLng: brand.baseLng,
                            },
                            serverTimeIso: new Date().toISOString(),
                          });
                        } finally {
                          setDownloadingInvoice(false);
                        }
                      }}
                      className={`w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-900 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 ${
                        lang === 'bn' ? 'font-bn' : ''
                      }`}
                    >
                      <Download className="w-4 h-4 text-amber-700" />
                      <span>
                        {downloadingInvoice
                          ? lang === 'bn'
                            ? 'ইনভয়েস তৈরি হচ্ছে…'
                            : 'Preparing PNG…'
                          : t.saveInvoicePngBtn}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleCloseDrawer}
                      className={`w-full min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold cursor-pointer ${
                        lang === 'bn' ? 'font-bn' : ''
                      }`}
                    >
                      {t.doneButton}
                    </button>
                  </div>
                </motion.div>
              ) : cart.length === 0 ? (
                /* EMPTY BAG */
                <div className="py-12 text-center space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center">
                    <ShoppingBag className="w-7 h-7" />
                  </div>
                  <div className="space-y-1">
                    <h3 className={`text-base font-bold text-slate-900 ${lang === 'bn' ? 'font-bn' : ''}`}>
                      {t.cartEmptyTitle}
                    </h3>
                    <p className={`text-xs text-slate-500 max-w-xs mx-auto leading-relaxed ${lang === 'bn' ? 'font-bn' : ''}`}>
                      {t.cartEmptyDesc}
                    </p>
                  </div>

                  {reorderLines.length > 0 && slotOpen && (
                    <div className="max-w-xs mx-auto text-left p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-2.5">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
                        <RotateCcw className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span className={lang === 'bn' ? 'font-bn' : ''}>
                          {lang === 'bn' ? 'গতবারের খাবার দ্রুত নিন' : 'Reorder Last Meal'}
                        </span>
                      </div>
                      <p className={`text-[11px] text-amber-900 leading-relaxed ${lang === 'bn' ? 'font-bn' : ''}`}>
                        {reorderLines
                          .map((r) => (lang === 'bn' ? r.menuItem.nameBn : r.menuItem.nameEn))
                          .join(', ')}
                      </p>
                      <button
                        type="button"
                        onClick={handleQuickReorder}
                        className={`w-full min-h-[38px] px-3 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer ${
                          lang === 'bn' ? 'font-bn' : ''
                        }`}
                      >
                        {lang === 'bn' ? '১-ট্যাপে ব্যাগে যোগ করুন' : 'Add Last Meal to Bag'}
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleCloseDrawer}
                    className={`mt-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer ${
                      lang === 'bn' ? 'font-bn' : ''
                    }`}
                  >
                    {t.browseDishesBtn}
                  </button>
                </div>
              ) : step === 'bag' ? (
                /* STEP 1: SEPARATE ITEMIZED BAG & ACCOUNTING */
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-semibold text-slate-500 ${lang === 'bn' ? 'font-bn' : ''}`}>
                      {activeSlot
                        ? lang === 'bn'
                          ? `${activeSlot.titleBn} · ${activeSlot.deliveryWindow}`
                          : `${activeSlot.title} · ${activeSlot.deliveryWindow}`
                        : ''}
                    </span>
                    <button
                      type="button"
                      onClick={onClearCart}
                      className={`text-xs text-slate-400 hover:text-red-600 transition-colors cursor-pointer ${
                        lang === 'bn' ? 'font-bn' : ''
                      }`}
                    >
                      {t.clearBag}
                    </button>
                  </div>

                  {/* Separate Item Rows */}
                  <div className="space-y-3">
                    <AnimatePresence initial={false}>
                      {cart.map((line) => {
                        const allowHalf = Boolean(line.menuItem.allowHalfStep);
                        const stepSize = allowHalf ? 0.5 : 1;
                        const minQty = allowHalf
                          ? Math.max(0.5, line.menuItem.minQuantity || 0.5)
                          : Math.max(1, Math.ceil(line.menuItem.minQuantity || 1));
                        const maxQty = Math.max(minQty, line.menuItem.maxQuantity || 10);
                        const lineTotal =
                          calculateLinearUnitPrice(line.menuItem.baseUnitPrice, line.portion) *
                          line.quantity;
                        const unitLabels = formatUnitLabel(line.portion, line.menuItem.unitType);
                        const unitSingle = getUnitSingularName(line.menuItem.unitType);
                        const displayVal =
                          portionDrafts[line.key] ??
                          (lang === 'bn'
                            ? englishToBanglaDigits(formatHalfStep(line.portion))
                            : formatHalfStep(line.portion));

                        return (
                          <motion.div
                            key={line.key}
                            layout
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, x: 30 }}
                            className="p-3.5 rounded-2xl border border-slate-200 bg-white flex items-start gap-3"
                          >
                            <div className="relative w-16 h-16 rounded-xl overflow-hidden bg-slate-100 shrink-0">
                              {line.menuItem.photoUrl && (
                                <Image
                                  src={line.menuItem.photoUrl}
                                  alt={line.menuItem.nameEn}
                                  fill
                                  sizes="64px"
                                  referrerPolicy="no-referrer"
                                  className="object-cover"
                                />
                              )}
                            </div>

                            <div className="flex-1 min-w-0 space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div
                                    className={`text-sm font-bold text-slate-900 truncate ${
                                      lang === 'bn' ? 'font-bn' : ''
                                    }`}
                                  >
                                    {lang === 'bn' ? line.menuItem.nameBn : line.menuItem.nameEn}
                                  </div>
                                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                    {formatTaka(line.menuItem.baseUnitPrice, lang)} /{' '}
                                    {lang === 'bn' ? unitSingle.bn : unitSingle.en.toLowerCase()} ·{' '}
                                    <span className={lang === 'bn' ? 'font-bn' : ''}>
                                      {lang === 'bn' ? unitLabels.bn : unitLabels.en}
                                    </span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => onRemoveLine(line.key)}
                                  aria-label="Remove item"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <div className="flex items-center justify-between gap-2">
                                <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
                                  <button
                                    type="button"
                                    disabled={line.portion <= minQty}
                                    onClick={() => {
                                      const next = normalizeStepQuantity(
                                        line.portion - stepSize,
                                        allowHalf,
                                        minQty,
                                        maxQty
                                      );
                                      onUpdatePortion(line.key, next);
                                      setPortionDrafts((prev) => {
                                        const copy = { ...prev };
                                        delete copy[line.key];
                                        return copy;
                                      });
                                    }}
                                    className="w-8 h-8 flex items-center justify-center text-slate-700 hover:bg-slate-200/70 disabled:opacity-35 cursor-pointer"
                                    aria-label="Decrease"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <input
                                    type="text"
                                    inputMode={allowHalf ? 'decimal' : 'numeric'}
                                    value={displayVal}
                                    onChange={(e) => {
                                      const v = e.target.value;
                                      setPortionDrafts((prev) => ({ ...prev, [line.key]: v }));
                                      const parsed = parseQuantityForStep(
                                        v,
                                        allowHalf,
                                        minQty,
                                        maxQty,
                                        false
                                      );
                                      if (parsed !== null) {
                                        onUpdatePortion(line.key, parsed);
                                      }
                                    }}
                                    onBlur={() => {
                                      setPortionDrafts((prev) => {
                                        const copy = { ...prev };
                                        delete copy[line.key];
                                        return copy;
                                      });
                                    }}
                                    className="w-11 h-8 text-center text-base sm:text-xs font-mono tabular-nums font-semibold bg-white border-x border-slate-200 focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    disabled={line.portion >= maxQty}
                                    onClick={() => {
                                      const next = normalizeStepQuantity(
                                        line.portion + stepSize,
                                        allowHalf,
                                        minQty,
                                        maxQty
                                      );
                                      onUpdatePortion(line.key, next);
                                      setPortionDrafts((prev) => {
                                        const copy = { ...prev };
                                        delete copy[line.key];
                                        return copy;
                                      });
                                    }}
                                    className="w-8 h-8 flex items-center justify-center text-slate-700 hover:bg-slate-200/70 disabled:opacity-35 cursor-pointer"
                                    aria-label="Increase"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                                  {formatTaka(lineTotal, lang)}
                                </div>
                              </div>
                            </div>
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>
                  </div>

                  {/* Free Delivery Notice */}
                  <div
                    className={`p-3 rounded-xl border text-xs ${
                      accounting.freeDeliveryApplied
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900 font-medium'
                        : 'bg-amber-50/70 border-amber-200/80 text-amber-950'
                    } ${lang === 'bn' ? 'font-bn' : ''}`}
                  >
                    {accounting.freeDeliveryApplied
                      ? t.freeDeliveryUnlocked
                      : t.freeDeliveryProgress(
                          lang === 'bn'
                            ? englishToBanglaDigits(accounting.boxesToFree)
                            : String(accounting.boxesToFree)
                        )}
                  </div>

                  {/* Promo Code Input */}
                  <div className="bg-amber-50/45 border border-amber-200/80 rounded-2xl p-3.5 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <Tag className="w-3.5 h-3.5 text-amber-700" />
                      <span className={lang === 'bn' ? 'font-bn' : ''}>
                        {lang === 'bn' ? 'প্রোমো কোড আছে?' : 'Have a Promo Code?'}
                      </span>
                    </div>
                    {appliedPromo ? (
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs">
                        <div className="min-w-0">
                          <span className="font-mono font-bold text-emerald-900">{appliedPromo.code}</span>
                          <span className="ml-2 text-emerald-700 font-semibold font-mono">
                            -{formatTaka(accounting.discountAmount, lang)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setAppliedPromo(null);
                            setPromoError(null);
                          }}
                          className="text-[11px] font-semibold text-red-700 hover:underline cursor-pointer shrink-0"
                        >
                          {lang === 'bn' ? 'বাদ দিন' : 'Remove'}
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={promoInput}
                          onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                          placeholder={lang === 'bn' ? 'কোড লিখুন (যেমন KU30)' : 'Enter code (e.g. KU30)'}
                          className="flex-1 min-h-[40px] px-3 py-1.5 text-base sm:text-xs font-mono uppercase bg-white border border-slate-200 rounded-xl"
                        />
                        <button
                          type="button"
                          disabled={promoBusy || !promoInput.trim()}
                          onClick={() => void handleApplyPromo()}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-45"
                        >
                          {promoBusy ? '…' : lang === 'bn' ? 'এপ্লাই' : 'Apply'}
                        </button>
                      </div>
                    )}
                    {promoError && <p className="text-[11px] text-red-700 font-medium">{promoError}</p>}
                    {!appliedPromo && activePromos.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {activePromos.slice(0, 3).map((p) => (
                          <button
                            key={p.code}
                            type="button"
                            onClick={() => void handleApplyPromo(p.code)}
                            className="px-2 py-1 rounded-lg border border-amber-300/80 bg-white hover:bg-amber-50 text-[11px] font-mono font-semibold text-amber-900 cursor-pointer"
                          >
                            {p.code} · {p.discountType === 'percent' ? `${p.discountValue}%` : formatTaka(p.discountValue, lang)}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Transparent Accounting Breakdown */}
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span className={lang === 'bn' ? 'font-bn' : ''}>{t.subtotal}</span>
                      <span className="font-mono tabular-nums font-medium text-slate-900">
                        {formatTaka(accounting.subtotal, lang)}
                      </span>
                    </div>
                    {accounting.discountAmount > 0 && (
                      <div className="flex justify-between text-emerald-700 font-semibold">
                        <span className={lang === 'bn' ? 'font-bn' : ''}>
                          {lang === 'bn' ? `প্রোমো ছাড় (${appliedPromo?.code})` : `Promo Discount (${appliedPromo?.code})`}
                        </span>
                        <span className="font-mono tabular-nums">
                          -{formatTaka(accounting.discountAmount, lang)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-slate-600">
                      <span className={lang === 'bn' ? 'font-bn' : ''}>{t.packaging}</span>
                      <span className="font-mono tabular-nums font-medium text-slate-900">
                        {formatTaka(accounting.packagingFee, lang)}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span className={lang === 'bn' ? 'font-bn' : ''}>{t.deliveryFee}</span>
                      <span
                        className={`font-mono tabular-nums font-medium ${
                          accounting.freeDeliveryApplied ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {accounting.freeDeliveryApplied
                          ? t.freeText
                          : formatTaka(accounting.deliveryFee, lang)}
                      </span>
                    </div>
                    <div className="pt-2.5 border-t border-slate-200 flex justify-between items-baseline">
                      <span className={`text-sm font-bold text-slate-900 ${lang === 'bn' ? 'font-bn' : ''}`}>
                        {t.grandTotal}
                      </span>
                      <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                        {formatTaka(accounting.totalAmount, lang)}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                /* STEP 2: DELIVERY FORM + GOOGLE MAPS PIN PICKER + DELIVERY NOTES */
                <form id="ghoroa-checkout-form" onSubmit={handleSubmitOrder} className="space-y-4">
                  <div className="grid grid-cols-1 gap-3.5">
                    <div>
                      <label className={`block text-xs font-semibold text-slate-700 mb-1 ${lang === 'bn' ? 'font-bn' : ''}`}>
                        {t.mobileLabel}
                      </label>
                      <input
                        type="tel"
                        required
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder={t.mobilePlaceholder}
                        className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600"
                      />
                      {phoneCheck && (
                        <p
                          className={`text-[11px] mt-1 ${
                            phoneCheck.blocked || phoneCheck.forceFullAdvance
                              ? 'text-red-700 font-medium'
                              : 'text-emerald-700'
                          }`}
                        >
                          {phoneCheck.message}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className={`block text-xs font-semibold text-slate-700 mb-1 ${lang === 'bn' ? 'font-bn' : ''}`}>
                        {t.nameLabel}
                      </label>
                      <input
                        type="text"
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder={t.namePlaceholder}
                        className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600"
                      />
                    </div>

                    <div>
                      <label className={`block text-xs font-semibold text-slate-700 mb-1 ${lang === 'bn' ? 'font-bn' : ''}`}>
                        {t.zoneLabel}
                      </label>
                      <select
                        value={effectiveZoneCode}
                        onChange={(e) => handleZoneChange(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600"
                      >
                        {zones.map((z) => (
                          <option key={z.id} value={z.code}>
                            {lang === 'bn' ? z.nameBn : z.name} ({formatTaka(z.deliveryFee, lang)})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className={`block text-xs font-semibold text-slate-700 mb-1 ${lang === 'bn' ? 'font-bn' : ''}`}>
                        {t.addressLabel}
                      </label>
                      <input
                        type="text"
                        required
                        value={messAddress}
                        onChange={(e) => setMessAddress(e.target.value)}
                        placeholder={t.addressPlaceholder}
                        className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600"
                      />
                    </div>

                    <div>
                      <label className={`block text-xs font-semibold text-slate-700 mb-1 ${lang === 'bn' ? 'font-bn' : ''}`}>
                        {t.floorLabel}
                      </label>
                      <input
                        type="text"
                        value={floorRoom}
                        onChange={(e) => setFloorRoom(e.target.value)}
                        placeholder={t.floorPlaceholder}
                        className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600"
                      />
                    </div>

                    {/* Google Maps Delivery Location Pin Picker */}
                    <div className="pt-1">
                      <DeliveryPinPicker
                        mapsApiKey={mapsApiKey}
                        lat={pinCoords.lat}
                        lng={pinCoords.lng}
                        onChange={setPinCoords}
                        lang={lang}
                      />
                    </div>

                    {/* Optional Delivery Notes for Rider */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          className={`text-xs font-semibold text-slate-700 flex items-center gap-1.5 ${
                            lang === 'bn' ? 'font-bn' : ''
                          }`}
                        >
                          <MapPin className="w-3.5 h-3.5 text-amber-700" />
                          <span>{t.deliveryNoteLabel}</span>
                        </label>
                        <span className={`text-[11px] text-slate-400 ${lang === 'bn' ? 'font-bn' : ''}`}>
                          {t.deliveryNoteOptional}
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        maxLength={180}
                        value={deliveryNote}
                        onChange={(e) => setDeliveryNote(e.target.value)}
                        placeholder={t.deliveryNotePlaceholder}
                        className={`w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600 ${
                          lang === 'bn' ? 'font-bn' : ''
                        }`}
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {notePresets.map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            onClick={() =>
                              setDeliveryNote((prev) =>
                                prev.includes(chip) ? prev : prev ? `${prev}, ${chip}` : chip
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] text-slate-700 transition-colors cursor-pointer ${
                              lang === 'bn' ? 'font-bn' : ''
                            }`}
                          >
                            + {chip}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* MFS Advance Section (only when required) */}
                  {accounting.advanceRequired > 0 ? (
                    <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-3">
                      <div>
                        <div className={`text-xs font-bold text-amber-950 ${lang === 'bn' ? 'font-bn' : ''}`}>
                          {t.advanceHeading}
                        </div>
                        <p className={`text-[11px] text-amber-900 mt-0.5 ${lang === 'bn' ? 'font-bn' : ''}`}>
                          {t.advanceSubtitle(formatTaka(accounting.advanceRequired, lang))}
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        {activeMfsAccounts.map((acc) => {
                          const selected = mfsProvider === acc.provider;
                          return (
                            <div
                              key={acc.provider}
                              onClick={() => setMfsProvider(acc.provider)}
                              className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                selected
                                  ? 'bg-white border-amber-600'
                                  : 'bg-white/70 border-amber-200/80 hover:bg-white'
                              }`}
                            >
                              <div className="text-xs">
                                <span className="font-bold text-slate-900">{acc.label}</span>
                                <span className="text-slate-500 ml-1.5">({acc.accountType})</span>
                                <div className="font-mono font-semibold text-amber-900 mt-0.5">
                                  {acc.number}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  void handleCopyAccount(acc.number);
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-medium text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                              >
                                {copiedAccount === acc.number ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                                <span>{copiedAccount === acc.number ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className={`block text-[11px] font-medium text-amber-950 mb-1 ${lang === 'bn' ? 'font-bn' : ''}`}>
                            {t.senderLabel}
                          </label>
                          <input
                            type="tel"
                            required
                            value={mfsSenderNumber}
                            onChange={(e) => setMfsSenderNumber(e.target.value)}
                            placeholder="017XXXXXXXX"
                            className="w-full min-h-[42px] px-3 py-1.5 text-base sm:text-xs font-mono bg-white border border-amber-200 rounded-xl"
                          />
                        </div>
                        <div>
                          <label className={`block text-[11px] font-medium text-amber-950 mb-1 ${lang === 'bn' ? 'font-bn' : ''}`}>
                            {t.paidAmountLabel}
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            required
                            value={advanceDisplayValue}
                            onChange={(e) =>
                              setAdvancePaidInput(banglaToEnglishDigits(e.target.value))
                            }
                            className="w-full min-h-[42px] px-3 py-1.5 text-base sm:text-xs font-mono bg-white border border-amber-200 rounded-xl"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className={`block text-[11px] font-medium text-amber-950 mb-1 ${lang === 'bn' ? 'font-bn' : ''}`}>
                            {t.trxLabel}
                          </label>
                          <input
                            type="text"
                            required
                            value={mfsTrxId}
                            onChange={(e) => setMfsTrxId(e.target.value.toUpperCase())}
                            placeholder="e.g. BKS8K29P1L"
                            className="w-full min-h-[42px] px-3 py-1.5 text-base sm:text-xs font-mono uppercase bg-white border border-amber-200 rounded-xl"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className={`p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 ${lang === 'bn' ? 'font-bn' : ''}`}>
                      {t.fullCodNote}
                    </div>
                  )}

                  {/* Compact Summary on Checkout */}
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                    {accounting.discountAmount > 0 && (
                      <div className="flex justify-between text-emerald-700 font-semibold">
                        <span className={lang === 'bn' ? 'font-bn' : ''}>
                          {lang === 'bn' ? `প্রোমো ছাড় (${appliedPromo?.code})` : `Promo (${appliedPromo?.code})`}
                        </span>
                        <span className="font-mono tabular-nums">
                          -{formatTaka(accounting.discountAmount, lang)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between font-bold text-slate-900">
                      <span className={lang === 'bn' ? 'font-bn' : ''}>{t.grandTotal}</span>
                      <span className="font-mono tabular-nums">
                        {formatTaka(accounting.totalAmount, lang)}
                      </span>
                    </div>
                    {accounting.advanceRequired > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span className={lang === 'bn' ? 'font-bn' : ''}>{t.advanceDue}</span>
                        <span className="font-mono tabular-nums">
                          {formatTaka(accounting.advanceRequired, lang)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-amber-800 font-semibold">
                      <span className={lang === 'bn' ? 'font-bn' : ''}>{t.codDue}</span>
                      <span className="font-mono tabular-nums">
                        {formatTaka(accounting.codDue, lang)}
                      </span>
                    </div>
                  </div>

                  {errorMsg && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </div>
                  )}
                </form>
              )}
            </div>

            {/* Sticky Drawer Footer */}
            {step !== 'confirmed' && cart.length > 0 && (
              <div className="px-5 py-4 border-t border-slate-200 bg-white shrink-0">
                {step === 'bag' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setStep('checkout');
                    }}
                    className={`w-full min-h-[48px] px-5 py-3 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      lang === 'bn' ? 'font-bn' : ''
                    }`}
                  >
                    <span>{t.proceedCheckout}</span>
                    <span className="opacity-75">·</span>
                    <span className="font-mono tabular-nums">
                      {formatTaka(accounting.totalAmount, lang)}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    form="ghoroa-checkout-form"
                    disabled={submitting || Boolean(phoneCheck?.blocked)}
                    className={`w-full min-h-[48px] px-5 py-3 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 ${
                      lang === 'bn' ? 'font-bn' : ''
                    }`}
                  >
                    <span>{submitting ? t.submittingOrder : t.confirmOrder}</span>
                    <span className="opacity-75">·</span>
                    <span className="font-mono tabular-nums">
                      {formatTaka(accounting.totalAmount, lang)}
                    </span>
                  </button>
                )}
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
