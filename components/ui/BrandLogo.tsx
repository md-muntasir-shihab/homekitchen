'use client';

import React, { useState } from 'react';
import Image from 'next/image';

interface BrandLogoProps {
  brandName: string;
  brandNameEn?: string;
  logoUrl?: string;
  accentColor?: string;
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  showSubtitle?: boolean;
  textClassName?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', { box: string; text: string; px: number }> = {
  sm: { box: 'w-8 h-8 rounded-lg', text: 'text-lg', px: 32 },
  md: { box: 'w-8 h-8 sm:w-9 sm:h-9 rounded-xl', text: 'text-xl sm:text-[22px]', px: 36 },
  lg: { box: 'w-10 h-10 sm:w-11 sm:h-11 rounded-xl', text: 'text-2xl', px: 44 },
};

export default function BrandLogo({
  brandName,
  brandNameEn,
  logoUrl,
  accentColor = '#B45309',
  size = 'md',
  showText = true,
  showSubtitle = false,
  textClassName = '',
}: BrandLogoProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const cfg = SIZE_CLASSES[size];

  const cleanUrl = (logoUrl || '').trim();
  const hasCustomLogo =
    Boolean(cleanUrl) && cleanUrl !== '/icon.svg' && failedSrc !== cleanUrl;

  const monogram = (brandName || 'ঘ').trim().charAt(0) || 'ঘ';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <span
        className={`relative overflow-hidden shrink-0 inline-flex items-center justify-center border ${cfg.box} ${
          hasCustomLogo
            ? 'bg-white border-slate-200/90'
            : 'border-transparent text-white shadow-xs'
        }`}
        style={hasCustomLogo ? undefined : { backgroundColor: accentColor }}
      >
        {hasCustomLogo ? (
          <Image
            src={cleanUrl}
            alt={brandName}
            fill
            sizes={`${cfg.px * 2}px`}
            referrerPolicy="no-referrer"
            onError={() => setFailedSrc(cleanUrl)}
            className="object-contain p-0.5"
          />
        ) : (
          <span className="font-bn font-bold text-base sm:text-lg leading-none select-none">
            {monogram}
          </span>
        )}
      </span>
      {showText && (
        <span className="inline-flex items-baseline gap-1.5 min-w-0">
          <span
            className={`font-bold font-bn tracking-tight text-slate-900 leading-none ${cfg.text} ${textClassName}`}
          >
            {brandName}
          </span>
          {showSubtitle && brandNameEn && (
            <span className="hidden sm:inline text-xs font-medium text-slate-400 leading-none">
              {brandNameEn}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
