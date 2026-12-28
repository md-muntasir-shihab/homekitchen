'use client';

import React, { useRef, useState } from 'react';
import Image from 'next/image';
import { ImagePlus, Info, Loader2, Trash2, Upload } from 'lucide-react';
import type { AdminLang } from './types';

interface ImageUploadFieldProps {
  value: string;
  onChange: (nextUrl: string) => void;
  authToken: string;
  lang: AdminLang;
  label: string;
  recommendedSize?: string;
  helperText?: string;
  aspectClass?: string;
  disabled?: boolean;
  allowRemove?: boolean;
}

export default function ImageUploadField({
  value,
  onChange,
  authToken,
  lang,
  label,
  recommendedSize = '800 × 600 px (4:3)',
  helperText,
  aspectClass = 'aspect-[4/3]',
  disabled = false,
  allowRemove = true,
}: ImageUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [detectedDims, setDetectedDims] = useState<{ w: number; h: number } | null>(null);

  const readFileDimensions = (file: File) => {
    try {
      const objectUrl = URL.createObjectURL(file);
      const img = new window.Image();
      img.onload = () => {
        setDetectedDims({ w: img.naturalWidth, h: img.naturalHeight });
        URL.revokeObjectURL(objectUrl);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
      };
      img.src = objectUrl;
    } catch {
      // Ignore dimension detection fallback
    }
  };

  const handleFile = async (file: File | undefined | null) => {
    if (!file || disabled) return;
    setError(null);

    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
    if (file.type && !allowedMimes.includes(file.type)) {
      setError(
        lang === 'bn'
          ? 'শুধুমাত্র JPG, PNG অথবা WebP ছবি আপলোড করা যাবে।'
          : 'Only JPG, PNG, or WebP images are supported.'
      );
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError(
        lang === 'bn'
          ? 'ছবির সাইজ ৫ MB-এর কম হতে হবে।'
          : 'Image size must be under 5 MB.'
      );
      return;
    }

    readFileDimensions(file);

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/admin/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Upload failed.');
        return;
      }

      if (typeof data.url === 'string' && data.url) {
        onChange(data.url);
      }
    } catch {
      setError(
        lang === 'bn'
          ? 'নেটওয়ার্ক সমস্যার কারণে ছবি আপলোড হয়নি।'
          : 'Network error while uploading image.'
      );
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className={`block text-xs font-semibold text-slate-700 ${lang === 'bn' ? 'font-bn' : ''}`}>
          {label}
        </label>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200/80 text-[11px] font-medium text-amber-900">
            <Info className="w-3 h-3 shrink-0 text-amber-700" />
            <span className={lang === 'bn' ? 'font-bn' : ''}>
              {lang === 'bn' ? 'রিকমেন্ডেড:' : 'Recommended:'}{' '}
              <strong className="font-mono">{recommendedSize}</strong>
            </span>
          </span>
          {value && allowRemove && !disabled && (
            <button
              type="button"
              onClick={() => {
                setDetectedDims(null);
                onChange('');
              }}
              className="text-[11px] font-medium text-red-600 hover:text-red-700 inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>{lang === 'bn' ? 'মুছুন' : 'Remove'}</span>
            </button>
          )}
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={disabled || uploading}
        onChange={(e) => void handleFile(e.target.files?.[0])}
        className="hidden"
      />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled && !uploading) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          void handleFile(e.dataTransfer.files?.[0]);
        }}
        className={`relative rounded-xl border-2 border-dashed overflow-hidden transition-colors ${
          dragOver
            ? 'border-amber-600 bg-amber-50/40'
            : 'border-slate-200 bg-slate-50/70 hover:border-slate-300'
        }`}
      >
        {value ? (
          <div className="space-y-2.5 p-2.5">
            <div className={`relative w-full ${aspectClass} rounded-lg overflow-hidden bg-slate-100 border border-slate-200`}>
              <Image
                src={value}
                alt={label}
                fill
                sizes="(max-width: 768px) 100vw, 480px"
                referrerPolicy="no-referrer"
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    setDetectedDims({ w: img.naturalWidth, h: img.naturalHeight });
                  }
                }}
                className="object-cover object-center"
              />
              {uploading && (
                <div className="absolute inset-0 bg-slate-900/50 flex items-center justify-center text-white text-xs font-semibold gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{lang === 'bn' ? 'আপলোড হচ্ছে…' : 'Uploading…'}</span>
                </div>
              )}
            </div>

            {!disabled && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] text-slate-500 space-y-0.5 min-w-0">
                  <div>
                    {lang === 'bn'
                      ? `রিকমেন্ড সাইজ: ${recommendedSize} · সর্বোচ্চ ৫ MB`
                      : `Recommended: ${recommendedSize} · JPG/PNG/WebP max 5 MB`}
                  </div>
                  {detectedDims && (
                    <div className="font-mono text-emerald-700 font-medium">
                      {lang === 'bn' ? 'আপলোডকৃত সাইজ:' : 'Current photo:'}{' '}
                      {detectedDims.w} × {detectedDims.h} px
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => inputRef.current?.click()}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5 text-amber-700" />
                  <span>{lang === 'bn' ? 'ছবি পরিবর্তন করুন' : 'Change Photo'}</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            disabled={disabled || uploading}
            onClick={() => inputRef.current?.click()}
            className="w-full py-7 px-4 flex flex-col items-center justify-center gap-2 text-center cursor-pointer disabled:opacity-50"
          >
            <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-amber-700">
              {uploading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <ImagePlus className="w-5 h-5" />
              )}
            </div>
            <div className="space-y-1">
              <div className={`text-xs font-semibold text-slate-800 ${lang === 'bn' ? 'font-bn' : ''}`}>
                {uploading
                  ? lang === 'bn'
                    ? 'ছবি আপলোড হচ্ছে…'
                    : 'Uploading photo…'
                  : lang === 'bn'
                    ? 'ডিভাইস থেকে ছবি আপলোড করুন'
                    : 'Upload Photo from Device'}
              </div>
              <p className="text-[11px] font-medium text-amber-900">
                {lang === 'bn'
                  ? `সেরা সাইজ: ${recommendedSize} (ফোন ও ডেক্সটপের জন্য পারফেক্ট)`
                  : `Best size: ${recommendedSize} (fits phones & desktops cleanly)`}
              </p>
              <p className="text-[11px] text-slate-500">
                {helperText ||
                  (lang === 'bn'
                    ? 'ট্যাপ করুন বা ছবি ড্র্যাগ করুন · JPG, PNG, WebP (সর্বোচ্চ ৫ MB)'
                    : 'Tap to browse or drag & drop · JPG, PNG, WebP up to 5 MB')}
              </p>
            </div>
          </button>
        )}
      </div>

      {error && (
        <p className="text-xs text-red-700 font-medium">{error}</p>
      )}
    </div>
  );
}
