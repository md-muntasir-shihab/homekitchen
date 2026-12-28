'use client';

import React, { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  Navigation,
  Phone,
  ShoppingBag,
  UtensilsCrossed,
} from 'lucide-react';
import { COPY, type Lang } from '@/lib/i18n';
import { englishToBanglaDigits, formatTaka } from '@/lib/numerals';

const emptySubscribe = () => () => {};

interface CustomerBottomNavProps {
  activeTab: 'menu' | 'track' | 'story';
  lang: Lang;
  helplineHref: string;
  cartCount: number;
  cartSubtotal: number;
  addPulse?: number;
  onOpenBag: () => void;
}

export default function CustomerBottomNav({
  activeTab,
  lang,
  helplineHref,
  cartCount,
  cartSubtotal,
  addPulse = 0,
  onOpenBag,
}: CustomerBottomNavProps) {
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const t = COPY[lang];
  const displayCount = isHydrated ? cartCount : 0;
  const displaySubtotal = isHydrated ? cartSubtotal : 0;
  const bagCountText =
    lang === 'bn' ? englishToBanglaDigits(displayCount) : String(displayCount);

  return (
    <nav
      aria-label="Mobile storefront navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] grid grid-cols-5 px-1 pt-1 pb-[max(env(safe-area-inset-bottom),6px)]"
    >
      {/* 1. Menu */}
      {activeTab === 'menu' ? (
        <a
          href="#todays-menu"
          aria-current="page"
          className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[52px] text-[10px] font-bold text-amber-800 active:scale-95 transition-transform ${
            lang === 'bn' ? 'font-bn' : ''
          }`}
        >
          <span className="absolute top-0 inset-x-3 h-[2px] rounded-full bg-amber-700" />
          <UtensilsCrossed className="w-[18px] h-[18px]" />
          <span className="truncate">{t.bottomNav.menu}</span>
        </a>
      ) : (
        <Link
          href="/#todays-menu"
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[52px] text-[10px] font-semibold text-slate-600 hover:text-amber-800 active:scale-95 transition-all ${
            lang === 'bn' ? 'font-bn' : ''
          }`}
        >
          <UtensilsCrossed className="w-[18px] h-[18px]" />
          <span className="truncate">{t.bottomNav.menu}</span>
        </Link>
      )}

      {/* 2. Track */}
      <Link
        href="/track"
        aria-current={activeTab === 'track' ? 'page' : undefined}
        className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[52px] text-[10px] active:scale-95 transition-all ${
          activeTab === 'track'
            ? 'font-bold text-amber-800'
            : 'font-semibold text-slate-600 hover:text-amber-800'
        } ${lang === 'bn' ? 'font-bn' : ''}`}
      >
        {activeTab === 'track' && (
          <span className="absolute top-0 inset-x-3 h-[2px] rounded-full bg-amber-700" />
        )}
        <Navigation className="w-[18px] h-[18px]" />
        <span className="truncate">{t.bottomNav.track}</span>
      </Link>

      {/* 3. Story */}
      <Link
        href="/story"
        aria-current={activeTab === 'story' ? 'page' : undefined}
        className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[52px] text-[10px] active:scale-95 transition-all ${
          activeTab === 'story'
            ? 'font-bold text-amber-800'
            : 'font-semibold text-slate-600 hover:text-amber-800'
        } ${lang === 'bn' ? 'font-bn' : ''}`}
      >
        {activeTab === 'story' && (
          <span className="absolute top-0 inset-x-3 h-[2px] rounded-full bg-amber-700" />
        )}
        <BookOpen className="w-[18px] h-[18px]" />
        <span className="truncate">{t.bottomNav.story}</span>
      </Link>

      {/* 4. Bag (always visible & interactive on /, /track, and /story) */}
      <button
        type="button"
        onClick={onOpenBag}
        className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[52px] text-[10px] active:scale-95 transition-all cursor-pointer ${
          displayCount > 0
            ? 'font-bold text-amber-800'
            : 'font-semibold text-slate-600 hover:text-amber-800'
        } ${lang === 'bn' ? 'font-bn' : ''}`}
      >
        <motion.span
          key={`bag-icon-${isHydrated ? addPulse : 0}`}
          initial={false}
          animate={
            isHydrated && addPulse > 0
              ? { scale: [1, 1.24, 0.92, 1.08, 1], y: [0, -5, 1, -2, 0] }
              : { scale: 1, y: 0 }
          }
          transition={{ duration: 0.46, ease: [0.22, 1, 0.36, 1] }}
          className={`relative inline-flex items-center justify-center rounded-lg px-2 py-0.5 transition-colors ${
            displayCount > 0 ? 'bg-amber-50' : ''
          }`}
        >
          <ShoppingBag className="w-[18px] h-[18px]" />
          <AnimatePresence>
            {displayCount > 0 && (
              <motion.span
                key={`bag-badge-${displayCount}-${isHydrated ? addPulse : 0}`}
                initial={{ scale: 0.4, opacity: 0 }}
                animate={
                  isHydrated && addPulse > 0
                    ? { scale: [0.8, 1.48, 0.88, 1.16, 1], opacity: 1 }
                    : { scale: 1, opacity: 1 }
                }
                exit={{ scale: 0.4, opacity: 0 }}
                transition={
                  isHydrated && addPulse > 0
                    ? { duration: 0.48, ease: [0.22, 1, 0.36, 1] }
                    : { type: 'spring', stiffness: 450, damping: 24 }
                }
                className="absolute -top-1.5 -right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-amber-700 text-white text-[10px] font-mono tabular-nums font-bold flex items-center justify-center shadow-xs"
              >
                {bagCountText}
              </motion.span>
            )}
          </AnimatePresence>
        </motion.span>
        <span className="truncate max-w-[66px]">
          {displayCount > 0
            ? formatTaka(displaySubtotal, lang)
            : t.bottomNav.bag}
        </span>
      </button>

      {/* 5. Call */}
      <a
        href={helplineHref}
        className={`flex flex-col items-center justify-center gap-0.5 min-h-[52px] text-[10px] font-semibold text-slate-600 hover:text-amber-800 active:scale-95 transition-all ${
          lang === 'bn' ? 'font-bn' : ''
        }`}
      >
        <Phone className="w-[18px] h-[18px]" />
        <span className="truncate">{t.bottomNav.call}</span>
      </a>
    </nav>
  );
}
