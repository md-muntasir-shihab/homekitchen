'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  ArrowDown,
  BookOpen,
  Clock,
  Globe,
  Lock,
  Navigation,
  Phone,
  RotateCcw,
  ShoppingBag,
} from 'lucide-react';
import {
  calculateLinearUnitPrice,
  englishToBanglaDigits,
  formatTaka,
} from '@/lib/numerals';
import { COPY, type Lang } from '@/lib/i18n';
import {
  BD_PHONE_REGEX,
  type MealSlot,
  type PhoneRiskResponse,
  type PublicStorePayload,
} from '@/lib/types';
import BrandLogo from '@/components/ui/BrandLogo';
import MapsQuotaBanner from '@/components/maps/MapsQuotaBanner';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';
import { LAST_ORDER_STORAGE_KEY } from '@/components/track/OrderTrackClient';
import MealListCard, { type MealCardAddPayload } from './MealListCard';
import CartDrawer, { CHECKOUT_PROFILE_STORAGE_KEY } from './CartDrawer';
import { useCart } from './CartProvider';
import CustomerBottomNav from './CustomerBottomNav';

interface StorefrontClientProps {
  initialData: PublicStorePayload;
  mapsApiKey: string;
}

const emptySubscribe = () => () => {};

function formatSlotCutoffTime(iso: string, lang: Lang): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const formatted = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Dhaka',
  }).format(date);
  return lang === 'bn' ? englishToBanglaDigits(formatted) : formatted;
}

function getEffectiveSlotStatus(slot: MealSlot, nowMs: number): 'open' | 'paused' | 'closed' {
  if (slot.status === 'closed') return 'closed';
  if (slot.status === 'paused') return 'paused';
  const cutoffTs = Date.parse(slot.cutoffIso);
  if (Number.isFinite(cutoffTs) && cutoffTs <= nowMs) {
    return 'closed';
  }
  return 'open';
}

export default function StorefrontClient({
  initialData,
  mapsApiKey,
}: StorefrontClientProps) {
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [store, setStore] = useState<PublicStorePayload>(initialData);
  const [nowMs, setNowMs] = useState<number>(() => {
    const parsed = Date.parse(initialData.serverTimeIso);
    return Number.isFinite(parsed) ? parsed : 0;
  });
  const syncedExpiredIdsRef = useRef<Set<string>>(new Set());

  const [lang, setLang] = useState<Lang>('bn');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [toast, setToast] = useState<{ title: string; key: number } | null>(null);
  const [lastOrder, setLastOrder] = useState<PhoneRiskResponse['lastCompletedOrder']>(null);

  const {
    selectedSlotId: persistedSlotId,
    setSelectedSlotId,
    cartOpen,
    setCartOpen,
    addToCart,
    updatePortion,
    removeLine,
    clearCart,
    getSyncedCart,
    addPulse,
  } = useCart();

  const t = COPY[lang];

  const defaultSlotId = useMemo(() => {
    const initNow = Date.parse(initialData.serverTimeIso);
    const openSlot = store.slots.find(
      (s) => getEffectiveSlotStatus(s, Number.isFinite(initNow) ? initNow : 0) === 'open'
    );
    return openSlot?.id ?? store.slots[0]?.id ?? '';
  }, [initialData.serverTimeIso, store.slots]);

  const effectiveSlotId = store.slots.some((s) => s.id === persistedSlotId)
    ? persistedSlotId
    : defaultSlotId;

  const refreshStore = useCallback(async () => {
    try {
      const res = await fetch('/api/public/store', { cache: 'no-store' });
      if (!res.ok) return;
      const fresh: PublicStorePayload = await res.json();
      setStore(fresh);
      const parsed = Date.parse(fresh.serverTimeIso);
      if (Number.isFinite(parsed)) {
        setNowMs(parsed);
      }
    } catch {
      // Ignore transient network drops
    }
  }, []);

  // Tick client clock every 15s so slots auto-deactivate right when cutoff passes
  useEffect(() => {
    const initialTick = window.setTimeout(() => {
      setNowMs(Date.now());
    }, 500);
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15000);
    return () => {
      window.clearTimeout(initialTick);
      window.clearInterval(interval);
    };
  }, []);

  // Trigger a single server sync when an open slot crosses its cutoff time
  useEffect(() => {
    if (!nowMs) return;
    let shouldSync = false;
    for (const slot of store.slots) {
      if (slot.status === 'open') {
        const cutoffTs = Date.parse(slot.cutoffIso);
        if (Number.isFinite(cutoffTs) && cutoffTs <= nowMs) {
          if (!syncedExpiredIdsRef.current.has(slot.id)) {
            syncedExpiredIdsRef.current.add(slot.id);
            shouldSync = true;
          }
        } else {
          syncedExpiredIdsRef.current.delete(slot.id);
        }
      }
    }
    if (shouldSync) {
      const timer = window.setTimeout(() => {
        void refreshStore();
      }, 250);
      return () => window.clearTimeout(timer);
    }
  }, [nowMs, store.slots, refreshStore]);

  // Fetch returning customer's last completed order for 1-tap reorder
  useEffect(() => {
    let savedPhone = '';
    try {
      const profRaw = window.localStorage.getItem(CHECKOUT_PROFILE_STORAGE_KEY);
      if (profRaw) {
        const prof = JSON.parse(profRaw) as { customerPhone?: string };
        if (prof?.customerPhone) savedPhone = prof.customerPhone;
      }
      if (!savedPhone) {
        const lastRaw = window.localStorage.getItem(LAST_ORDER_STORAGE_KEY);
        if (lastRaw) {
          const last = JSON.parse(lastRaw) as { phone?: string };
          if (last?.phone) savedPhone = last.phone;
        }
      }
    } catch {
      // Ignore storage error
    }
    if (!BD_PHONE_REGEX.test(savedPhone)) return;
    let active = true;
    fetch(`/api/public/phone-check?phone=${encodeURIComponent(savedPhone)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PhoneRiskResponse | null) => {
        if (active && data?.lastCompletedOrder?.items?.length) {
          setLastOrder(data.lastCompletedOrder);
        }
      })
      .catch(() => {
        // Silent failure
      });
    return () => {
      active = false;
    };
  }, []);

  // Subscribe to SSE updates so live admin menu/category/slot/hero/logo changes sync seamlessly
  useEffect(() => {
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/realtime/stream');
      es.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data);
          if (parsed?.type && parsed.type !== 'connected') {
            void refreshStore();
          }
        } catch {
          // Ignore malformed keepalive frames
        }
      };
    } catch {
      // SSE optional
    }
    return () => {
      if (es) es.close();
    };
  }, [refreshStore]);

  const syncedCart = useMemo(
    () => getSyncedCart(store.menuItems),
    [getSyncedCart, store.menuItems]
  );

  const activeSlot = useMemo(
    () => store.slots.find((s) => s.id === effectiveSlotId) ?? store.slots[0] ?? null,
    [store.slots, effectiveSlotId]
  );

  const activeSlotStatus = useMemo(() => {
    if (!activeSlot) return 'closed' as const;
    return getEffectiveSlotStatus(activeSlot, nowMs);
  }, [activeSlot, nowMs]);

  const slotOpen = activeSlotStatus === 'open';

  const slotDishCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const slot of store.slots) {
      counts.set(
        slot.id,
        store.menuItems.filter((m) => m.slotIds.includes(slot.id)).length
      );
    }
    return counts;
  }, [store.slots, store.menuItems]);

  const slotDishes = useMemo(() => {
    if (!activeSlot) return store.menuItems;
    return store.menuItems.filter((m) => m.slotIds.includes(activeSlot.id));
  }, [store.menuItems, activeSlot]);

  const categoryTabs = useMemo(() => {
    const dynamicCats = (store.categories || [])
      .filter((c) => c.active)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((c) => ({
        id: c.slug,
        label: lang === 'bn' ? c.nameBn : c.nameEn,
      }));
    return [{ id: 'all', label: t.categories.all }, ...dynamicCats];
  }, [store.categories, lang, t.categories.all]);

  const effectiveCategory = categoryTabs.some((c) => c.id === categoryFilter)
    ? categoryFilter
    : 'all';

  const visibleDishes = useMemo(() => {
    if (effectiveCategory === 'all') return slotDishes;
    return slotDishes.filter((d) => d.category === effectiveCategory);
  }, [slotDishes, effectiveCategory]);

  const cartSummary = useMemo(() => {
    const count = syncedCart.length;
    const subtotal = syncedCart.reduce(
      (sum, line) =>
        sum +
        calculateLinearUnitPrice(line.menuItem.baseUnitPrice, line.portion) * line.quantity,
      0
    );
    return { count, subtotal };
  }, [syncedCart]);

  const handleAddToCart = (payload: MealCardAddPayload) => {
    if (!slotOpen) return;
    if (activeSlot && persistedSlotId !== activeSlot.id) {
      setSelectedSlotId(activeSlot.id);
    }
    addToCart(payload.menuItem, payload.portion);
    const dishTitle = lang === 'bn' ? payload.menuItem.nameBn : payload.menuItem.nameEn;
    setToast({ title: `${dishTitle} — ${t.addedToast}`, key: Date.now() });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const { brand } = store;
  const hero = brand.hero;
  const bagCountText =
    lang === 'bn' ? englishToBanglaDigits(cartSummary.count) : String(cartSummary.count);

  const announcementText =
    lang === 'bn' ? brand.announcement : brand.announcementEn || brand.announcement;
  const heroEyebrow = lang === 'bn' ? hero.eyebrowBn || hero.eyebrow : hero.eyebrow;
  const heroHeadline = lang === 'bn' ? hero.headlineBn || hero.headline : hero.headline;
  const heroSubheadline = lang === 'bn' ? hero.subheadlineBn || hero.subheadline : hero.subheadline;
  const heroCta = lang === 'bn' ? hero.ctaLabelBn || t.exploreMenu : hero.ctaLabel;
  const heroHighlight =
    lang === 'bn' ? hero.highlightNoteBn || hero.highlightNote : hero.highlightNote;

  const helplineHref = `tel:${brand.helpline.replace(/[^0-9+]/g, '')}`;

  return (
    <div className="min-h-screen bg-[#FAF9F7] text-slate-900 pb-24 md:pb-0 overflow-x-clip">
      {/* Google Maps Demo Key Quota Warning Banner */}
      <MapsQuotaBanner />

      {/* Quiet Top Announcement Strip */}
      {announcementText && (
        <div
          className={`bg-slate-900 text-slate-100 text-[11px] sm:text-xs px-3 sm:px-4 py-1.5 text-center leading-snug ${
            lang === 'bn' ? 'font-bn' : ''
          }`}
        >
          {announcementText}
        </div>
      )}

      {/* Refined Mobile-First 3-Zone Customer Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-2.5 sm:gap-4">
          {/* Zone 1: Responsive Brand Logo + Wordmark */}
          <a href="#top" className="shrink-0">
            <BrandLogo
              brandName={brand.brandName}
              brandNameEn={brand.brandNameEn}
              logoUrl={brand.logoUrl}
              accentColor={brand.accentColor}
              size="sm"
              showSubtitle
            />
          </a>

          {/* Zone 2: Balanced Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-semibold">
            <a
              href="#todays-menu"
              className={`relative py-1 text-amber-800 whitespace-nowrap after:content-[''] after:absolute after:inset-x-0 after:-bottom-[18px] after:h-[2px] after:bg-amber-700 ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              {t.navMenu}
            </a>
            <Link
              href="/track"
              className={`text-slate-600 hover:text-slate-900 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              <Navigation className="w-3.5 h-3.5 text-amber-700" />
              <span>{t.navTrack}</span>
            </Link>
            <Link
              href="/story"
              className={`text-slate-600 hover:text-slate-900 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-amber-700" />
              <span>{t.navStory}</span>
            </Link>
          </nav>

          {/* Zone 3: PWA Install + Language Switch + Primary Bag CTA */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton lang={lang} compact className="min-h-[36px] md:min-h-[40px] rounded-xl" />

            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'bn' ? 'en' : 'bn'))}
              aria-label="Switch language"
              className="min-h-[36px] md:min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 text-amber-700" />
              <span>{lang === 'bn' ? 'EN' : 'বাংলা'}</span>
            </button>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className={`hidden md:inline-flex min-h-[42px] px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 active:scale-[0.97] text-white text-sm font-semibold items-center gap-2 shadow-sm shadow-amber-900/10 transition-all cursor-pointer ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
              <span>{t.bagButton}</span>
              {isHydrated && (
                <AnimatePresence mode="popLayout">
                  {cartSummary.count > 0 && (
                    <motion.span
                      key={`${cartSummary.count}-${addPulse}`}
                      initial={{ scale: 0.5, opacity: 0 }}
                      animate={
                        addPulse > 0
                          ? { scale: [0.85, 1.48, 0.88, 1.16, 1], opacity: 1 }
                          : { scale: 1, opacity: 1 }
                      }
                      exit={{ scale: 0.5, opacity: 0 }}
                      transition={
                        addPulse > 0
                          ? { duration: 0.48, ease: [0.22, 1, 0.36, 1] }
                          : { type: 'spring', stiffness: 450, damping: 24 }
                      }
                      className="min-w-[20px] h-5 px-1.5 rounded-full bg-white text-amber-900 text-[11px] font-mono tabular-nums font-bold inline-flex items-center justify-center"
                    >
                      {bagCountText}
                    </motion.span>
                  )}
                </AnimatePresence>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Compact Mobile-First Editorial Hero Banner */}
      <section id="top" className="bg-white border-b border-slate-200/80 overflow-hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-10 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-7 lg:gap-12 items-center">
            {/* Left: Editorial Copy */}
            <div className="lg:col-span-6 space-y-3 sm:space-y-4">
              <p
                className={`text-[11px] sm:text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 animate-in fade-in slide-in-from-bottom-2 duration-500 ${
                  lang === 'bn' ? 'font-bn tracking-normal' : ''
                }`}
              >
                {heroEyebrow}
              </p>

              <h1
                className={`text-[22px] sm:text-4xl lg:text-[42px] font-bold tracking-tight text-slate-900 leading-[1.18] animate-in fade-in slide-in-from-bottom-3 duration-500 delay-75 fill-mode-both ${
                  lang === 'bn' ? 'font-bn' : ''
                }`}
              >
                {heroHeadline}
              </h1>

              <p
                className={`text-[13px] sm:text-base text-slate-600 leading-relaxed max-w-xl animate-in fade-in slide-in-from-bottom-3 duration-500 delay-150 fill-mode-both ${
                  lang === 'bn' ? 'font-bn' : ''
                }`}
              >
                {heroSubheadline}
              </p>

              <div className="flex items-center gap-2.5 pt-0.5 animate-in fade-in slide-in-from-bottom-2 duration-500 delay-200 fill-mode-both">
                <a
                  href="#todays-menu"
                  className={`flex-1 sm:flex-none min-h-[44px] px-4 sm:px-6 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 active:scale-[0.98] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm shadow-amber-900/15 transition-all ${
                    lang === 'bn' ? 'font-bn' : ''
                  }`}
                >
                  <span>{heroCta}</span>
                  <ArrowDown className="w-4 h-4" />
                </a>

                <Link
                  href="/story"
                  className={`min-h-[44px] px-3.5 sm:px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    lang === 'bn' ? 'font-bn' : ''
                  }`}
                >
                  <BookOpen className="w-4 h-4 text-amber-700" />
                  <span>{t.navStory}</span>
                </Link>
              </div>

              {heroHighlight && (
                <p className={`text-[11px] sm:text-xs text-slate-500 ${lang === 'bn' ? 'font-bn' : ''}`}>
                  {heroHighlight}
                </p>
              )}
            </div>

            {/* Right: Editorial Food Photography — tighter 16:9 on phones so menu sits closer */}
            <div className="lg:col-span-6 animate-in fade-in zoom-in-95 duration-700">
              <div className="relative aspect-[16/9] sm:aspect-[16/10] w-full rounded-2xl overflow-hidden border border-slate-200/80 shadow-sm sm:shadow-md shadow-slate-900/5 bg-slate-100">
                <Image
                  src={hero.imageUrl || '/images/hero_bangladeshi_feast.jpg'}
                  alt={brand.brandNameEn}
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 560px"
                  referrerPolicy="no-referrer"
                  className="object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Standalone Menu Section */}
      <main id="todays-menu" className="max-w-6xl mx-auto px-3.5 sm:px-6 py-6 sm:py-11 space-y-4 sm:space-y-6 scroll-mt-16">
        {/* Section Header + Meal Slot Timing Selector */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3.5 sm:gap-4">
          <div className="space-y-0.5 sm:space-y-1">
            <h2
              className={`text-xl sm:text-3xl font-bold tracking-tight text-slate-900 ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              {t.todaysMenuHeading}
            </h2>
            <p className={`text-xs sm:text-sm text-slate-500 ${lang === 'bn' ? 'font-bn' : ''}`}>
              {t.todaysMenuSubtitle}
            </p>
          </div>

          {/* Horizontal Snap-Scroll Meal Slot Switcher */}
          <div className="flex items-stretch gap-2 sm:gap-2.5 overflow-x-auto pb-1 -mx-3.5 px-3.5 sm:mx-0 sm:px-0 snap-x snap-mandatory no-scrollbar">
            {store.slots.map((slot) => {
              const isActive = activeSlot?.id === slot.id;
              const status = getEffectiveSlotStatus(slot, nowMs);
              const cutoffText = formatSlotCutoffTime(slot.cutoffIso, lang);
              const count = slotDishCounts.get(slot.id) ?? 0;
              const countLabel =
                lang === 'bn'
                  ? `${englishToBanglaDigits(count)}টি পদ`
                  : `${count} ${count === 1 ? 'dish' : 'dishes'}`;

              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => setSelectedSlotId(slot.id)}
                  className={`snap-start min-w-[172px] sm:min-w-[215px] px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-2xl border text-left transition-all active:scale-[0.98] shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                      : 'bg-white border-slate-200 text-slate-800 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-xs sm:text-sm font-bold ${lang === 'bn' ? 'font-bn' : ''}`}>
                      {lang === 'bn' ? slot.titleBn : slot.title}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
                        status === 'open'
                          ? isActive
                            ? 'text-emerald-300'
                            : 'text-emerald-700'
                          : status === 'paused'
                            ? isActive
                              ? 'text-amber-300'
                              : 'text-amber-700'
                            : isActive
                              ? 'text-red-300'
                              : 'text-red-600'
                      } ${lang === 'bn' ? 'font-bn' : ''}`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          status === 'open'
                            ? 'bg-emerald-500'
                            : status === 'paused'
                              ? 'bg-amber-500'
                              : 'bg-red-500'
                        }`}
                      />
                      <span>
                        {status === 'open'
                          ? countLabel
                          : status === 'paused'
                            ? t.slotPaused
                            : t.slotClosed}
                      </span>
                    </span>
                  </div>

                  <div
                    className={`mt-1 text-[11px] flex items-center gap-1.5 ${
                      isActive ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {status === 'closed' ? (
                      <Lock className="w-3 h-3 text-red-400 shrink-0" />
                    ) : (
                      <Clock className="w-3 h-3 shrink-0" />
                    )}
                    <span className={`truncate ${lang === 'bn' ? 'font-bn' : ''}`}>
                      {status === 'open' && cutoffText
                        ? `${t.orderUntilLabel}: ${cutoffText}`
                        : slot.deliveryWindow}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Slot Timing Summary Strip */}
        {activeSlot && slotOpen && (
          <div className="px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-xl bg-white border border-slate-200/80 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] sm:text-xs text-slate-600">
            <div className={`flex items-center gap-1.5 ${lang === 'bn' ? 'font-bn' : ''}`}>
              <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>
                <strong className="text-slate-900">
                  {lang === 'bn' ? activeSlot.titleBn : activeSlot.title}
                </strong>
                {' · '}
                {t.orderUntilLabel}:{' '}
                <strong className="text-amber-800 font-mono">
                  {formatSlotCutoffTime(activeSlot.cutoffIso, lang)}
                </strong>
              </span>
            </div>
            <span className={`text-slate-500 ${lang === 'bn' ? 'font-bn' : ''}`}>
              {lang === 'bn' ? 'ডেলিভারি' : 'Delivery'}: {activeSlot.deliveryWindow}
            </span>
          </div>
        )}

        {/* Strict Post-Cutoff Closed / Paused Notice */}
        {activeSlot && !slotOpen && (
          <div
            className={`p-3.5 sm:p-4 rounded-2xl border flex items-start gap-2.5 text-xs sm:text-sm ${
              activeSlotStatus === 'closed'
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-amber-50 border-amber-200 text-amber-950'
            } ${lang === 'bn' ? 'font-bn' : ''}`}
          >
            <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold">
                {activeSlotStatus === 'closed' ? t.slotClosedBanner : t.slotPausedBanner}
              </p>
              <p className="text-xs opacity-80">
                {lang === 'bn'
                  ? `নির্ধারিত শেষ সময় ছিল: ${formatSlotCutoffTime(activeSlot.cutoffIso, lang)} · এই ব্যাচের খাবারগুলোর অর্ডার বর্তমানে নিষ্ক্রিয়।`
                  : `Order cutoff was ${formatSlotCutoffTime(activeSlot.cutoffIso, lang)} · Dishes in this batch are automatically deactivated until reopened.`}
              </p>
            </div>
          </div>
        )}

        {/* Sticky Mobile App-Style Horizontal Category Filter Strip */}
        <div className="sticky top-14 md:static z-20 -mx-3.5 px-3.5 py-2 sm:mx-0 sm:px-0 sm:py-0 bg-[#FAF9F7]/95 sm:bg-transparent backdrop-blur-md sm:backdrop-blur-none border-b border-slate-200/70 sm:border-none">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {categoryTabs.map((tab) => {
              const isActive = effectiveCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategoryFilter(tab.id)}
                  className={`relative min-h-[38px] sm:min-h-[40px] px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-white'
                      : 'text-slate-600 hover:text-slate-900 bg-white border border-slate-200'
                  } ${lang === 'bn' ? 'font-bn' : ''}`}
                >
                  {isActive &&
                    (isHydrated ? (
                      <motion.span
                        layoutId="activeCategoryTab"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-0 rounded-xl bg-amber-700 -z-0"
                      />
                    ) : (
                      <span className="absolute inset-0 rounded-xl bg-amber-700 -z-0" />
                    ))}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 1-Tap Reorder Last Meal Strip for Returning Customers */}
        {isHydrated && slotOpen && lastOrder && (() => {
          const matched = lastOrder.items
            .map((it) => {
              const dish = store.menuItems.find((m) => m.id === it.menuItemId && m.active);
              return dish ? { dish, pieces: it.pieces } : null;
            })
            .filter((x): x is { dish: (typeof store.menuItems)[number]; pieces: number } => Boolean(x));
          if (matched.length === 0) return null;
          return (
            <div className="p-3.5 sm:p-4 rounded-2xl bg-amber-50/80 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-amber-700 text-white flex items-center justify-center shrink-0">
                  <RotateCcw className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className={`text-xs font-bold text-amber-950 ${lang === 'bn' ? 'font-bn' : ''}`}>
                    {lang === 'bn' ? 'আবারও স্বাগতম! গতবারের খাবার ১-ট্যাপে নিন' : 'Welcome back! Reorder your last meal'}
                  </div>
                  <p className={`text-[11px] text-amber-900 truncate mt-0.5 ${lang === 'bn' ? 'font-bn' : ''}`}>
                    {matched.map((m) => (lang === 'bn' ? m.dish.nameBn : m.dish.nameEn)).join(' · ')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  for (const m of matched) {
                    addToCart(m.dish, m.pieces);
                  }
                  setToast({
                    title:
                      lang === 'bn'
                        ? `গতবারের ${englishToBanglaDigits(matched.length)}টি খাবার ব্যাগে যোগ হয়েছে`
                        : `Added ${matched.length} item(s) from your last order`,
                    key: Date.now(),
                  });
                }}
                className={`min-h-[38px] px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm shadow-amber-900/15 ${
                  lang === 'bn' ? 'font-bn' : ''
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'ব্যাগে যোগ করুন' : 'Reorder'}</span>
              </button>
            </div>
          );
        })()}

        {/* Standalone Meal Cards Grid */}
        {visibleDishes.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500 font-bn">
            {t.emptyCategory}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-5">
            {visibleDishes.map((dish, idx) => (
              <MealListCard
                key={dish.id}
                item={dish}
                lang={lang}
                index={idx}
                disabled={!slotOpen}
                onAdd={handleAddToCart}
              />
            ))}
          </div>
        )}
      </main>

      {/* Clean Customer-Only Footer */}
      <footer className="mt-10 bg-white border-t border-slate-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <BrandLogo
              brandName={brand.brandName}
              brandNameEn={brand.campusName}
              logoUrl={brand.logoUrl}
              accentColor={brand.accentColor}
              size="sm"
              showSubtitle
            />
            <p className={`text-xs text-slate-500 ${lang === 'bn' ? 'font-bn' : ''}`}>
              {t.footerNote}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-600">
            <Link
              href="/track"
              className={`hover:text-amber-800 transition-colors ${lang === 'bn' ? 'font-bn' : ''}`}
            >
              {t.navTrack}
            </Link>
            <Link
              href="/track#delivery-areas"
              className={`hover:text-amber-800 transition-colors ${lang === 'bn' ? 'font-bn' : ''}`}
            >
              {t.navAreas}
            </Link>
            <Link
              href="/story"
              className={`hover:text-amber-800 transition-colors ${lang === 'bn' ? 'font-bn' : ''}`}
            >
              {t.navStory}
            </Link>
            <a
              href={helplineHref}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 transition-colors ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              <Phone className="w-3.5 h-3.5 text-amber-700" />
              <span>
                {t.helplineLabel}: <span className="font-mono">{brand.helpline}</span>
              </span>
            </a>
          </div>
        </div>
      </footer>

      {/* Unified Mobile App-Style Fixed Bottom Navigation Bar */}
      <CustomerBottomNav
        activeTab="menu"
        lang={lang}
        helplineHref={helplineHref}
        cartCount={cartSummary.count}
        cartSubtotal={cartSummary.subtotal}
        addPulse={addPulse}
        onOpenBag={() => setCartOpen(true)}
      />

      {/* Client-Only Interactive Overlays (Toast + Slide-Over Cart Drawer) */}
      {isHydrated && (
        <MotionConfig reducedMotion="user">
          {/* Animated Add-to-Bag Toast */}
          <AnimatePresence>
            {toast && !cartOpen && (
              <motion.div
                key={toast.key}
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.96 }}
                className="fixed bottom-[76px] md:bottom-6 inset-x-3.5 sm:inset-x-auto sm:right-4 z-40 sm:max-w-xs bg-slate-900 text-white rounded-2xl shadow-xl px-4 py-3 flex items-center justify-between gap-3"
              >
                <span className={`text-xs font-medium truncate ${lang === 'bn' ? 'font-bn' : ''}`}>
                  {toast.title}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setToast(null);
                    setCartOpen(true);
                  }}
                  className={`px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold shrink-0 cursor-pointer ${
                    lang === 'bn' ? 'font-bn' : ''
                  }`}
                >
                  {t.viewBag}
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Separate Animated Slide-Over Cart Drawer */}
          <CartDrawer
            open={cartOpen}
            onClose={() => setCartOpen(false)}
            lang={lang}
            mapsApiKey={mapsApiKey}
            brand={brand}
            zones={store.zones}
            activeSlot={activeSlot}
            slotOpen={slotOpen}
            menuItems={store.menuItems}
            activePromos={store.activePromos || []}
            cart={syncedCart}
            onUpdatePortion={updatePortion}
            onRemoveLine={removeLine}
            onClearCart={clearCart}
            onOrderSuccess={() => {
              void refreshStore();
            }}
          />
        </MotionConfig>
      )}
    </div>
  );
}
