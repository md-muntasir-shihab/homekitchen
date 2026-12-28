'use client';

import React, { useMemo, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  ArrowRight,
  BookOpen,
  Clock,
  Globe,
  Lock,
  MapPin,
  Navigation,
  Phone,
  ShoppingBag,
} from 'lucide-react';
import { COPY, type Lang } from '@/lib/i18n';
import { calculateLinearUnitPrice, englishToBanglaDigits } from '@/lib/numerals';
import type { PublicStorePayload, StoryConfig } from '@/lib/types';
import BrandLogo from '@/components/ui/BrandLogo';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';
import CartDrawer from '@/components/storefront/CartDrawer';
import { useCart } from '@/components/storefront/CartProvider';
import CustomerBottomNav from '@/components/storefront/CustomerBottomNav';

const emptySubscribe = () => () => {};

interface StoryClientProps {
  initialData: PublicStorePayload;
  mapsApiKey: string;
}

const FALLBACK_STORY: StoryConfig = {
  eyebrowEn: 'Our Kitchen Story',
  eyebrowBn: 'আমাদের গল্প',
  headlineEn: 'Born from a simple promise: honest home-cooked meals away from home',
  headlineBn: 'বাড়ির বাইরে থেকেও মায়ের হাতের খাঁটি ঘরোয়া স্বাদ — এটাই আমাদের শুরু',
  subtitleEn:
    'Started beside Khulna University Main Gate so students and families never have to settle for oily hotel food.',
  subtitleBn:
    'খুলনা বিশ্ববিদ্যালয় মেইন গেটের পাশেই আমাদের ছোট্ট ঘরোয়া রান্নাঘর — যাতে মেস, হল কিংবা বাসার সবাই প্রতিদিন কম তেলে তাজা ও স্বাস্থ্যসম্মত ঘরের খাবার খেতে পারে।',
  imageUrl: '/images/hero_bangladeshi_feast.jpg',
  paragraphsEn: [
    'Every morning our kitchen team visits the fresh bazaar to hand-pick river fish, tender meat, clean vegetables, and Miniket rice. Nothing is frozen overnight or reused.',
    'We cook strictly in pre-ordered daily batches so every plate arrives steaming warm right on schedule.',
  ],
  paragraphsBn: [
    'প্রতিদিন ভোরে আমাদের কিচেন টিম স্থানীয় কাঁচাবাজার থেকে তাজা মাছ, মাংস, সবজি ও মিনিকেট চাল সংগ্রহ করে। আগের বেলার বাসি খাবার কখনো পরিবেশন করা হয় না।',
    'নির্দিষ্ট প্রি-অর্ডার ব্যাচে রান্না হয় বলে প্রতিটি খাবার টাটকা ও গরম অবস্থায় সময়মতো পৌঁছে যায়।',
  ],
  highlights: [
    {
      titleEn: 'Daily Fresh Bazaar',
      titleBn: 'প্রতিদিন সকালের তাজা বাজার',
      descriptionEn: 'Fresh fish, meat, and clean vegetables sourced every morning.',
      descriptionBn: 'রান্নার আগেই প্রতিদিন সকালে বাছাইকৃত তাজা মাছ, মাংস ও শাকসবজি সংগ্রহ করা হয়।',
    },
    {
      titleEn: 'Light Oil & Honest Spices',
      titleBn: 'কম তেল ও খাঁটি ঘরোয়া মসলা',
      descriptionEn: 'Zero tasting salt or artificial color, safe for everyday student meals.',
      descriptionBn: 'কোনো টেস্টিং সল্ট বা কৃত্রিম রঙ ছাড়াই প্রতিদিনের খাওয়ার উপযোগী স্বাস্থ্যকর রান্না।',
    },
    {
      titleEn: 'Strict Batch Timing',
      titleBn: 'সময়মতো ব্যাচ ডেলিভারি',
      descriptionEn: 'Lunch and Dinner batches close on schedule so meals arrive hot.',
      descriptionBn: 'দুপুর ও রাতের আলাদা অর্ডার টাইম থাকায় খাবার রান্না শেষে গরম অবস্থাতেই পৌঁছে যায়।',
    },
  ],
  kitchenNoteEn: 'Kitchen Location: Beside KU Main Gate, Gollamari, Khulna.',
  kitchenNoteBn: 'কিচেন লোকেশন: খুলনা বিশ্ববিদ্যালয় মেইন গেট সংলগ্ন, গল্লামারী, খুলনা।',
  founderSignoffEn: 'Team Ghoroa Kitchen',
  founderSignoffBn: 'টিম ঘরোয়া কিচেন',
};

function formatCutoffShort(iso: string, lang: Lang): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const formatted = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Dhaka',
  }).format(d);
  return lang === 'bn' ? englishToBanglaDigits(formatted) : formatted;
}

export default function StoryClient({ initialData, mapsApiKey }: StoryClientProps) {
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [lang, setLang] = useState<Lang>('bn');
  const t = COPY[lang];
  const { brand, slots, zones, menuItems, serverTimeIso } = initialData;
  const story = brand.story || FALLBACK_STORY;
  const helplineHref = `tel:${brand.helpline.replace(/[^0-9+]/g, '')}`;

  const {
    selectedSlotId,
    cartOpen,
    setCartOpen,
    updatePortion,
    removeLine,
    clearCart,
    getSyncedCart,
    addPulse,
  } = useCart();

  const syncedCart = useMemo(() => getSyncedCart(menuItems), [getSyncedCart, menuItems]);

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

  const activeSlot = useMemo(() => {
    const baseNow = Date.parse(serverTimeIso);
    const nowRef = Number.isFinite(baseNow) ? baseNow : 0;
    const byId = slots.find((s) => s.id === selectedSlotId);
    if (byId) return byId;
    const open = slots.find((s) => {
      if (s.status !== 'open') return false;
      const cutoffTs = Date.parse(s.cutoffIso);
      return !Number.isFinite(cutoffTs) || cutoffTs > nowRef;
    });
    return open ?? slots[0] ?? null;
  }, [slots, selectedSlotId, serverTimeIso]);

  const slotOpen = useMemo(() => {
    if (!activeSlot || activeSlot.status !== 'open') return false;
    const baseNow = Date.parse(serverTimeIso);
    const cutoffTs = Date.parse(activeSlot.cutoffIso);
    if (Number.isFinite(baseNow) && Number.isFinite(cutoffTs) && cutoffTs <= baseNow) {
      return false;
    }
    return true;
  }, [activeSlot, serverTimeIso]);

  const bagCountText =
    lang === 'bn' ? englishToBanglaDigits(cartSummary.count) : String(cartSummary.count);

  const eyebrow = lang === 'bn' ? story.eyebrowBn || story.eyebrowEn : story.eyebrowEn;
  const headline = lang === 'bn' ? story.headlineBn || story.headlineEn : story.headlineEn;
  const subtitle = lang === 'bn' ? story.subtitleBn || story.subtitleEn : story.subtitleEn;
  const paragraphs =
    lang === 'bn'
      ? story.paragraphsBn.length > 0
        ? story.paragraphsBn
        : story.paragraphsEn
      : story.paragraphsEn.length > 0
        ? story.paragraphsEn
        : story.paragraphsBn;
  const kitchenNote =
    lang === 'bn' ? story.kitchenNoteBn || story.kitchenNoteEn : story.kitchenNoteEn;
  const signoff =
    lang === 'bn' ? story.founderSignoffBn || story.founderSignoffEn : story.founderSignoffEn;

  return (
    <div className="min-h-screen bg-[#FAF9F7] text-slate-900 pb-24 md:pb-0 overflow-x-clip">
      {/* Unified 3-Zone Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-2.5 sm:gap-4">
          <Link href="/" className="shrink-0">
            <BrandLogo
              brandName={brand.brandName}
              brandNameEn={brand.brandNameEn}
              logoUrl={brand.logoUrl}
              accentColor={brand.accentColor}
              size="sm"
              showSubtitle
            />
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-semibold"
          >
            <Link
              href="/#todays-menu"
              className={`text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              {t.navMenu}
            </Link>
            <Link
              href="/track"
              className={`text-slate-600 hover:text-slate-900 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              <Navigation className="w-3.5 h-3.5 text-amber-700" />
              <span>{t.navTrack}</span>
            </Link>
            <Link
              href="/story"
              aria-current="page"
              className={`relative py-1 text-amber-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 after:content-[''] after:absolute after:inset-x-0 after:-bottom-[18px] after:h-[2px] after:bg-amber-700 ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-amber-700" />
              <span>{t.navStory}</span>
            </Link>
          </nav>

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
              className={`hidden md:inline-flex min-h-[42px] px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 active:scale-[0.97] text-white text-sm font-semibold items-center gap-2 shadow-sm shadow-amber-900/10 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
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

      {/* Editorial Hero Section */}
      <section className="bg-white border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-4">
              <p
                className={`text-xs font-semibold text-amber-800 tracking-wide ${
                  lang === 'bn' ? 'font-bn tracking-normal text-sm' : 'uppercase tracking-[0.1em]'
                }`}
              >
                {eyebrow}
              </p>

              <h1
                className={`text-2xl sm:text-4xl lg:text-[40px] font-bold tracking-tight text-slate-900 leading-[1.2] text-balance ${
                  lang === 'bn' ? 'font-bn' : ''
                }`}
              >
                {headline}
              </h1>

              <p
                className={`text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl ${
                  lang === 'bn' ? 'font-bn' : ''
                }`}
              >
                {subtitle}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  href="/#todays-menu"
                  className={`min-h-[46px] px-5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                    lang === 'bn' ? 'font-bn' : ''
                  }`}
                >
                  <span>{t.exploreMenu}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/track#delivery-areas"
                  className={`min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                    lang === 'bn' ? 'font-bn' : ''
                  }`}
                >
                  <MapPin className="w-4 h-4 text-amber-700" />
                  <span>{t.navAreas}</span>
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative aspect-[4/3] lg:h-full lg:min-h-[340px] w-full rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-100">
                <Image
                  src={story.imageUrl || brand.hero.imageUrl || '/images/hero_bangladeshi_feast.jpg'}
                  alt={brand.brandNameEn}
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 560px"
                  referrerPolicy="no-referrer"
                  className="object-cover object-center"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-12 sm:space-y-16">
        {/* Narrative Prose */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10">
          <div className="lg:col-span-4 space-y-2">
            <h2
              className={`text-xl sm:text-2xl font-bold tracking-tight text-slate-900 ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              {lang === 'bn' ? 'কেন আমরা শুরু করেছিলাম' : 'Why we cook this way'}
            </h2>
            <p className={`text-xs sm:text-sm text-slate-500 leading-relaxed ${lang === 'bn' ? 'font-bn' : ''}`}>
              {brand.campusName} · {zones.length}{' '}
              {lang === 'bn' ? 'টি ডেলিভারি জোন' : 'active delivery zones'}
            </p>
          </div>

          <div className="lg:col-span-8 space-y-4 max-w-2xl">
            {paragraphs.map((para, idx) => (
              <p
                key={idx}
                className={`text-sm sm:text-base text-slate-700 leading-[1.8] ${
                  lang === 'bn' ? 'font-bn' : ''
                }`}
              >
                {para}
              </p>
            ))}

            <div className="pt-4 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className={`text-sm font-bold text-slate-900 ${lang === 'bn' ? 'font-bn' : ''}`}>
                  — {signoff}
                </div>
                {kitchenNote && (
                  <p className={`text-xs text-slate-500 mt-0.5 ${lang === 'bn' ? 'font-bn' : ''}`}>
                    {kitchenNote}
                  </p>
                )}
              </div>
              <a
                href={helplineHref}
                className={`min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 transition-colors ${
                  lang === 'bn' ? 'font-bn' : ''
                }`}
              >
                <Phone className="w-3.5 h-3.5 text-amber-700" />
                <span className="font-mono">{brand.helpline}</span>
              </a>
            </div>
          </div>
        </section>

        {/* Three Kitchen Promise Pillars (clean editorial numbering, zero pills) */}
        {story.highlights.length > 0 && (
          <section className="pt-10 border-t border-slate-200/80 space-y-6">
            <div className="space-y-1">
              <h2
                className={`text-xl sm:text-2xl font-bold tracking-tight text-slate-900 ${
                  lang === 'bn' ? 'font-bn' : ''
                }`}
              >
                {lang === 'bn' ? 'আমাদের রান্নাঘরের প্রতিশ্রুতি' : 'Our kitchen standards'}
              </h2>
              <p className={`text-xs sm:text-sm text-slate-500 ${lang === 'bn' ? 'font-bn' : ''}`}>
                {lang === 'bn'
                  ? 'প্রতিদিন একই মান বজায় রাখতে যে নিয়মগুলো আমরা মেনে চলি।'
                  : 'The non-negotiable habits behind every single meal box we send out.'}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {story.highlights.map((item, idx) => (
                <article
                  key={idx}
                  className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-2.5"
                >
                  <div className="text-xs font-mono font-bold text-amber-800">
                    {String(idx + 1).padStart(2, '0')}.
                  </div>
                  <h3
                    className={`text-base font-bold text-slate-900 ${
                      lang === 'bn' ? 'font-bn' : ''
                    }`}
                  >
                    {lang === 'bn' ? item.titleBn || item.titleEn : item.titleEn}
                  </h3>
                  <p
                    className={`text-xs sm:text-sm text-slate-600 leading-relaxed ${
                      lang === 'bn' ? 'font-bn' : ''
                    }`}
                  >
                    {lang === 'bn' ? item.descriptionBn || item.descriptionEn : item.descriptionEn}
                  </p>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Daily Meal Batch Timing Schedule */}
        <section className="pt-10 border-t border-slate-200/80 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              <h2
                className={`text-xl sm:text-2xl font-bold tracking-tight text-slate-900 ${
                  lang === 'bn' ? 'font-bn' : ''
                }`}
              >
                {lang === 'bn' ? 'প্রতিদিনের অর্ডার ও ডেলিভারি সময়সূচি' : 'Daily ordering & delivery schedule'}
              </h2>
              <p className={`text-xs sm:text-sm text-slate-500 ${lang === 'bn' ? 'font-bn' : ''}`}>
                {lang === 'bn'
                  ? 'প্রতিটি বেলার নির্ধারিত কাট-অফ সময়ের মধ্যে অর্ডার করলে সময়মতো গরম খাবার পাবেন।'
                  : 'Place your pre-order before each batch cutoff so we cook your portion fresh.'}
              </p>
            </div>

            <Link
              href="/#todays-menu"
              className={`text-xs font-semibold text-amber-800 hover:text-amber-900 inline-flex items-center gap-1 self-start sm:self-auto ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              <span>{t.exploreMenu}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {slots.map((slot) => {
              const isOpen = slot.status === 'open';
              return (
                <div
                  key={slot.id}
                  className="bg-white border border-slate-200/90 rounded-2xl p-5 flex items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span
                        className={`font-semibold ${
                          isOpen ? 'text-emerald-700' : 'text-red-700'
                        } ${lang === 'bn' ? 'font-bn' : ''}`}
                      >
                        {isOpen
                          ? lang === 'bn'
                            ? 'অর্ডার চালু আছে'
                            : 'Open for Orders'
                          : slot.status === 'paused'
                            ? t.slotPaused
                            : t.slotClosed}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {t.orderUntilLabel}: {formatCutoffShort(slot.cutoffIso, lang)}
                      </span>
                    </div>
                    <h3
                      className={`text-base font-bold text-slate-900 ${
                        lang === 'bn' ? 'font-bn' : ''
                      }`}
                    >
                      {lang === 'bn' ? slot.titleBn : slot.title}
                    </h3>
                    <div className="text-xs text-slate-600 flex items-center gap-1.5">
                      {isOpen ? (
                        <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-red-600 shrink-0" />
                      )}
                      <span>
                        {t.deliveryTimeLabel}:{' '}
                        <span className="font-mono font-semibold text-slate-800">
                          {slot.deliveryWindow}
                        </span>
                      </span>
                    </div>
                  </div>

                  <Link
                    href="/#todays-menu"
                    className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold shrink-0 inline-flex items-center gap-1.5 transition-colors ${
                      isOpen
                        ? 'bg-slate-900 hover:bg-amber-800 text-white'
                        : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                    } ${lang === 'bn' ? 'font-bn' : ''}`}
                  >
                    <span>{lang === 'bn' ? 'মেনু দেখুন' : 'View Menu'}</span>
                  </Link>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="mt-8 bg-white border-t border-slate-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <BrandLogo
              brandName={brand.brandName}
              logoUrl={brand.logoUrl}
              accentColor={brand.accentColor}
              size="sm"
            />
            <p className={`text-xs text-slate-500 ${lang === 'bn' ? 'font-bn' : ''}`}>
              {t.footerNote} · {brand.campusName}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600">
            <Link href="/#todays-menu" className="hover:text-slate-900">
              {t.navMenu}
            </Link>
            <Link href="/track" className="hover:text-slate-900">
              {t.navTrack}
            </Link>
            <Link href="/track#delivery-areas" className="hover:text-slate-900">
              {t.navAreas}
            </Link>
            <a href={helplineHref} className="font-mono font-semibold text-slate-900 hover:text-amber-800">
              {brand.helpline}
            </a>
          </div>
        </div>
      </footer>

      {/* Unified Mobile Bottom Navigation with persistent Bag */}
      <CustomerBottomNav
        activeTab="story"
        lang={lang}
        helplineHref={helplineHref}
        cartCount={cartSummary.count}
        cartSubtotal={cartSummary.subtotal}
        addPulse={addPulse}
        onOpenBag={() => setCartOpen(true)}
      />

      {/* Shared Slide-Over Cart Drawer */}
      {isHydrated && (
        <MotionConfig reducedMotion="user">
          <CartDrawer
            open={cartOpen}
            onClose={() => setCartOpen(false)}
            lang={lang}
            mapsApiKey={mapsApiKey}
            brand={brand}
            zones={zones}
            activeSlot={activeSlot}
            slotOpen={slotOpen}
            cart={syncedCart}
            onUpdatePortion={updatePortion}
            onRemoveLine={removeLine}
            onClearCart={clearCart}
            onOrderSuccess={() => {}}
          />
        </MotionConfig>
      )}
    </div>
  );
}
