'use client';

import { useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from './usePWAInstall';

interface PWAInstallButtonProps {
  lang?: 'bn' | 'en';
  compact?: boolean;
  className?: string;
}

export function PWAInstallButton({
  lang = 'bn',
  compact = false,
  className = '',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) return null;

  const label = lang === 'bn' ? 'অ্যাপ ইনস্টল' : 'Install App';
  const shortLabel = lang === 'bn' ? 'অ্যাপ' : 'App';

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (isIOS && !isInstallable) {
            setShowIOSGuide(true);
          } else {
            void install();
          }
        }}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 font-semibold text-amber-900 transition-colors hover:bg-amber-100 active:scale-[0.98] ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs'
        } ${className}`}
        aria-label={label}
      >
        <Download className="h-3.5 w-3.5 shrink-0 text-amber-700" />
        <span className={compact ? 'hidden sm:inline' : ''}>{label}</span>
        {compact && <span className="sm:hidden">{shortLabel}</span>}
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-stone-950/60 p-4 backdrop-blur-[2px] sm:items-center"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-stone-900">
                    {lang === 'bn'
                      ? 'হোম স্ক্রিনে ঘরোয়া যোগ করুন'
                      : 'Install Ghoroa App'}
                  </h3>
                  <p className="text-xs text-stone-500">
                    {lang === 'bn'
                      ? 'iPhone / Safari এর জন্য সহজ ২ ধাপ'
                      : '2 quick steps on iOS Safari'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ol className="space-y-2.5 rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-sm text-stone-700">
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-stone-900 text-xs font-bold text-white">
                  1
                </span>
                <span>
                  {lang === 'bn' ? (
                    <>
                      নিচের বার থেকে{' '}
                      <span className="inline-flex items-center gap-1 font-semibold text-stone-900">
                        <Share className="h-3.5 w-3.5 text-amber-700" />
                        Share
                      </span>{' '}
                      বাটনে ট্যাপ করুন।
                    </>
                  ) : (
                    <>
                      Tap the{' '}
                      <span className="inline-flex items-center gap-1 font-semibold text-stone-900">
                        <Share className="h-3.5 w-3.5 text-amber-700" />
                        Share
                      </span>{' '}
                      button in Safari&apos;s toolbar.
                    </>
                  )}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-stone-900 text-xs font-bold text-white">
                  2
                </span>
                <span>
                  {lang === 'bn' ? (
                    <>
                      তালিকা থেকে{' '}
                      <span className="inline-flex items-center gap-1 font-semibold text-stone-900">
                        <PlusSquare className="h-3.5 w-3.5 text-amber-700" />
                        Add to Home Screen
                      </span>{' '}
                      সিলেক্ট করে Add চাপুন।
                    </>
                  ) : (
                    <>
                      Select{' '}
                      <span className="inline-flex items-center gap-1 font-semibold text-stone-900">
                        <PlusSquare className="h-3.5 w-3.5 text-amber-700" />
                        Add to Home Screen
                      </span>{' '}
                      and tap Add.
                    </>
                  )}
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full rounded-xl bg-stone-900 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-stone-800"
            >
              {lang === 'bn' ? 'বুঝেছি' : 'Got it'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
