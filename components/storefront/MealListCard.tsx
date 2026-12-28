'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { Check, Minus, Plus, ShoppingBag, UtensilsCrossed } from 'lucide-react';
import {
  calculateLinearUnitPrice,
  englishToBanglaDigits,
  formatHalfStep,
  formatTaka,
  getUnitSingularName,
  normalizeStepQuantity,
  parseQuantityForStep,
} from '@/lib/numerals';
import { COPY, type Lang } from '@/lib/i18n';
import type { MenuItem } from '@/lib/types';

export interface MealCardAddPayload {
  menuItem: MenuItem;
  portion: number;
}

interface MealListCardProps {
  item: MenuItem;
  lang: Lang;
  disabled?: boolean;
  index: number;
  onAdd: (payload: MealCardAddPayload) => void;
}

export default function MealListCard({
  item,
  lang,
  disabled,
  index,
  onAdd,
}: MealListCardProps) {
  const t = COPY[lang];
  const allowHalf = Boolean(item.allowHalfStep);
  const stepSize = allowHalf ? 0.5 : 1;
  const minQty = allowHalf
    ? Math.max(0.5, item.minQuantity || 0.5)
    : Math.max(1, Math.ceil(item.minQuantity || 1));
  const maxQty = Math.max(minQty, item.maxQuantity || 10);

  const presets =
    item.recommendedAmounts && item.recommendedAmounts.length > 0
      ? item.recommendedAmounts
      : allowHalf
        ? [0.5, 1, 1.5, 2]
        : [1, 2, 3];

  const defaultPortion = presets.includes(1) ? 1 : presets[0];

  const [portion, setPortion] = useState<number>(defaultPortion);
  const [rawInput, setRawInput] = useState<string>(
    lang === 'bn'
      ? englishToBanglaDigits(formatHalfStep(defaultPortion))
      : formatHalfStep(defaultPortion)
  );
  const [justAdded, setJustAdded] = useState(false);

  const unitInfo = getUnitSingularName(item.unitType);
  const livePrice = calculateLinearUnitPrice(item.baseUnitPrice, portion);

  const applyPortion = (nextVal: number) => {
    const safe = normalizeStepQuantity(nextVal, allowHalf, minQty, maxQty);
    setPortion(safe);
    setRawInput(
      lang === 'bn'
        ? englishToBanglaDigits(formatHalfStep(safe))
        : formatHalfStep(safe)
    );
  };

  const handleCustomChange = (value: string) => {
    setRawInput(value);
    const parsed = parseQuantityForStep(value, allowHalf, minQty, maxQty, false);
    if (parsed !== null) {
      setPortion(parsed);
    }
  };

  const handleCustomBlur = () => {
    const parsed = parseQuantityForStep(rawInput, allowHalf, minQty, maxQty, false);
    const safe = parsed ?? portion;
    setPortion(safe);
    setRawInput(
      lang === 'bn'
        ? englishToBanglaDigits(formatHalfStep(safe))
        : formatHalfStep(safe)
    );
  };

  const handleAdd = () => {
    if (disabled) return;
    onAdd({ menuItem: item, portion });
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1000);
  };

  const primaryTitle = lang === 'bn' ? item.nameBn : item.nameEn;
  const secondaryTitle = lang === 'bn' ? item.nameEn : item.nameBn;
  const descriptionText =
    lang === 'bn' && item.descriptionBn ? item.descriptionBn : item.description;

  const formatNum = (val: number) => {
    const s = formatHalfStep(val);
    return lang === 'bn' ? englishToBanglaDigits(s) : s;
  };

  return (
    <article
      className="group bg-white border border-slate-200/90 hover:border-slate-300 rounded-2xl overflow-hidden transition-all duration-200 hover:shadow-md sm:hover:-translate-y-0.5 flex flex-col sm:flex-row animate-in fade-in slide-in-from-bottom-2 duration-300 fill-mode-both"
      style={{ animationDelay: `${Math.min(index * 40, 200)}ms` }}
    >
      {/* Tablet/Desktop Side Food Photograph (hidden on narrow mobile, shown inside compact mobile top row below) */}
      <div className="hidden sm:block relative sm:w-44 md:w-48 sm:min-h-[210px] shrink-0 bg-slate-100 overflow-hidden">
        {item.photoUrl ? (
          <Image
            src={item.photoUrl}
            alt={primaryTitle}
            fill
            sizes="(max-width: 1024px) 220px, 200px"
            referrerPolicy="no-referrer"
            className="object-cover object-center transition-transform duration-500 ease-out group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-400">
            <UtensilsCrossed className="w-8 h-8" />
          </div>
        )}
      </div>

      {/* Content Area */}
      <div className="flex-1 min-w-0 p-3.5 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-3">
        {/* Top Row: Compact horizontal thumbnail + info on mobile, clean info block on desktop */}
        <div className="flex items-start gap-3 sm:block">
          {/* Mobile Compact Square Thumbnail (96x96) for high-density thumb browsing */}
          <div className="sm:hidden relative w-[88px] h-[88px] rounded-xl overflow-hidden shrink-0 bg-slate-100 border border-slate-100">
            {item.photoUrl ? (
              <Image
                src={item.photoUrl}
                alt={primaryTitle}
                fill
                sizes="96px"
                referrerPolicy="no-referrer"
                className="object-cover object-center"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-slate-400">
                <UtensilsCrossed className="w-6 h-6" />
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3
                  className={`text-[15px] sm:text-lg font-bold text-slate-900 leading-snug tracking-tight ${
                    lang === 'bn' ? 'font-bn' : ''
                  }`}
                >
                  {primaryTitle}
                </h3>
                <p
                  className={`text-[11px] sm:text-xs text-slate-400 truncate ${
                    lang === 'bn' ? '' : 'font-bn'
                  }`}
                >
                  {secondaryTitle}
                </p>
              </div>

              <div className="text-right shrink-0">
                <div className="text-[15px] sm:text-lg font-bold font-mono tabular-nums text-slate-900 leading-tight">
                  {formatTaka(livePrice, lang)}
                </div>
                <div className="text-[10px] sm:text-[11px] text-slate-500 font-mono tabular-nums whitespace-nowrap">
                  {formatTaka(item.baseUnitPrice, lang)}/{lang === 'bn' ? unitInfo.bn : unitInfo.en.toLowerCase()}
                </div>
              </div>
            </div>

            <p
              className={`text-[12px] sm:text-[13px] text-slate-600 leading-snug sm:leading-relaxed line-clamp-2 ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              {descriptionText}
            </p>
          </div>
        </div>

        {/* Middle: Recommended Portions + Tactile Stepper */}
        <div className="space-y-1.5 sm:space-y-2 pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-[11px] font-medium text-slate-500 ${lang === 'bn' ? 'font-bn' : ''}`}>
              {t.portionLabel} ({lang === 'bn' ? unitInfo.bn : unitInfo.en})
            </span>
            {!allowHalf && (
              <span className={`text-[10px] text-slate-400 ${lang === 'bn' ? 'font-bn' : ''}`}>
                {t.wholeOnlyHint}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {presets.map((amt) => {
              const isSelected = Math.abs(portion - amt) < 1e-6;
              return (
                <button
                  key={amt}
                  type="button"
                  disabled={disabled}
                  onClick={() => applyPortion(amt)}
                  className={`min-h-[36px] min-w-[38px] px-2.5 py-1 rounded-lg border text-xs font-mono tabular-nums font-semibold transition-colors active:scale-95 cursor-pointer ${
                    isSelected
                      ? 'bg-amber-700 border-amber-700 text-white shadow-xs'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {formatNum(amt)}
                </button>
              );
            })}

            {/* Tactile Custom Quantity Stepper */}
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50/70 overflow-hidden ml-auto">
              <button
                type="button"
                disabled={disabled || portion <= minQty}
                onClick={() => applyPortion(portion - stepSize)}
                aria-label="Decrease portion"
                className="w-8 h-9 flex items-center justify-center text-slate-700 hover:bg-slate-200/70 active:bg-slate-200 disabled:opacity-35 transition-colors cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <input
                type="text"
                inputMode={allowHalf ? 'decimal' : 'numeric'}
                value={rawInput}
                disabled={disabled}
                onChange={(e) => handleCustomChange(e.target.value)}
                onBlur={handleCustomBlur}
                aria-label={`${primaryTitle} ${t.customLabel}`}
                className="w-10 h-9 text-center text-sm sm:text-xs font-mono tabular-nums font-semibold text-slate-900 bg-white border-x border-slate-200 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-amber-600/30"
              />
              <button
                type="button"
                disabled={disabled || portion >= maxQty}
                onClick={() => applyPortion(portion + stepSize)}
                aria-label="Increase portion"
                className="w-8 h-9 flex items-center justify-center text-slate-700 hover:bg-slate-200/70 active:bg-slate-200 disabled:opacity-35 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Bottom: Clean Primary CTA */}
        <button
          type="button"
          disabled={disabled}
          onClick={handleAdd}
          className={`w-full min-h-[42px] sm:min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
            justAdded
              ? 'bg-emerald-700 text-white'
              : 'bg-slate-900 hover:bg-amber-800 text-white'
          } ${lang === 'bn' ? 'font-bn' : ''}`}
        >
          {justAdded ? (
            <>
              <Check className="w-4 h-4" />
              <span>{t.addedToast}</span>
            </>
          ) : (
            <>
              <ShoppingBag className="w-4 h-4" />
              <span>{t.addToBag}</span>
              <span className="opacity-70">·</span>
              <span className="font-mono tabular-nums">{formatTaka(livePrice, lang)}</span>
            </>
          )}
        </button>
      </div>
    </article>
  );
}
