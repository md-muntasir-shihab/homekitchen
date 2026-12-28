'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  BookOpen,
  Database,
  Download,
  ExternalLink,
  Palette,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  ACCENT_PRESETS,
  type AdvanceRuleMode,
  type BrandConfig,
  type MfsAccount,
  type StoryConfig,
  type StoryHighlight,
} from '@/lib/types';
import BrandLogo from '@/components/ui/BrandLogo';
import ImageUploadField from './ImageUploadField';
import type { AdminActionRunner, AdminLang, AdminStatePayload } from './types';

interface HeroBrandTabProps {
  brand: BrandConfig;
  authToken: string;
  canEdit: boolean;
  busy: boolean;
  lang: AdminLang;
  onRunAction: AdminActionRunner;
  onStateRestored?: (nextState: AdminStatePayload) => void;
}

const FALLBACK_STORY: StoryConfig = {
  eyebrowBn: 'আমাদের গল্প · খুলনা বিশ্ববিদ্যালয়',
  eyebrowEn: 'Our Story · Khulna University',
  headlineBn: 'হল আর মেসের ব্যস্ত জীবনে মায়ের হাতের ঘরোয়া স্বাদ',
  headlineEn: 'Warm, honest home cooking for student life at KU',
  subtitleBn:
    'বাজারের অতিরিক্ত তেল-মসলা নয় — প্রতিদিন সকালে তাজা বাজার করে, ঘরোয়া রান্নাঘরে স্বল্প আঁচে রান্না করা খাবার সময়মতো পৌঁছে দিই।',
  subtitleEn:
    'No heavy restaurant grease — fresh morning bazaar ingredients cooked slowly in small batches and delivered warm before mealtime.',
  imageUrl: '/images/hero_bangladeshi_feast.jpg',
  paragraphsBn: [
    'খুলনা বিশ্ববিদ্যালয়ের শিক্ষার্থীদের সবচেয়ে বড় দুশ্চিন্তা—প্রতিদিন দুপুরে আর রাতে পরিষ্কার, তাজা ও ঘরোয়া মানের খাবার কোথায় পাওয়া যাবে। সেই ভাবনা থেকেই আমাদের ছোট্ট ঘরোয়া রান্নাঘরের যাত্রা।',
    'আমাদের রান্নাঘরে প্রতিদিন সকালের তাজা মাছ, দেশি সবজি আর ঘরোয়া মসলা ব্যবহার করা হয়। প্রতি বেলার অর্ডার নির্দিষ্ট সময় পর্যন্ত নিয়ে ঠিক সেই পরিমাণ খাবারই রান্না হয়—যাতে প্রতিটি বক্স গরম আর টাটকা থাকে।',
  ],
  paragraphsEn: [
    'Every Khulna University student knows how hard it is to find clean, light, genuinely homemade meals between classes and mess life. Our small campus kitchen started to solve that daily struggle.',
    'We buy fresh fish, chicken, and seasonal vegetables every morning, take pre-orders up to each meal cutoff, and cook in measured batches so every box arrives warm and fresh.',
  ],
  highlights: [
    {
      titleBn: 'প্রতিদিন তাজা বাজার',
      titleEn: 'Fresh Morning Bazaar',
      descriptionBn: 'ফ্রিজে জমানো খাবার নয়—প্রতিদিন সকালে বাজার করে রান্না।',
      descriptionEn: 'Cooked fresh from morning market produce with zero reheated stock.',
    },
    {
      titleBn: 'কম তেল, ঘরোয়া মসলা',
      titleEn: 'Light Oil, Home Spices',
      descriptionBn: 'নিয়মিত খাওয়ার উপযোগী হালকা ও স্বাস্থ্যকর রান্না।',
      descriptionEn: 'Balanced, everyday home seasoning comfortable for daily meals.',
    },
    {
      titleBn: 'সময়মতো ক্যাম্পাস ডেলিভারি',
      titleEn: 'On-Time Campus Delivery',
      descriptionBn: 'হল ও মেসের গেটে নির্দিষ্ট সময়ের মধ্যে গরম খাবার।',
      descriptionEn: 'Warm boxes handed over at hall and mess gates on schedule.',
    },
  ],
  kitchenNoteBn: 'গল্লামারী ও খুলনা বিশ্ববিদ্যালয় মেইন গেট সংলগ্ন ঘরোয়া কিচেন',
  kitchenNoteEn: 'Home Kitchen near Gollamari & Khulna University Main Gate',
  founderSignoffBn: '— ঘরোয়া কিচেন টিম, খুলনা বিশ্ববিদ্যালয়',
  founderSignoffEn: '— The Ghoroa Kitchen Team, Khulna University',
};

function splitParagraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export default function HeroBrandTab({
  brand,
  authToken,
  canEdit,
  busy,
  lang,
  onRunAction,
  onStateRestored,
}: HeroBrandTabProps) {
  const initialStory: StoryConfig = brand.story || FALLBACK_STORY;
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    rawText: string;
    fileName: string;
    ordersCount: number;
    menuCount: number;
    customersCount: number;
    exportedAt?: string;
  } | null>(null);

  const handleDownloadBackup = async () => {
    setBackupBusy(true);
    setBackupNotice(null);
    try {
      const res = await fetch('/api/admin/backup', {
        headers: { Authorization: `Bearer ${authToken}` },
        cache: 'no-store',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setBackupNotice({ type: 'err', text: err.error || 'Backup export failed.' });
        return;
      }
      const blob = await res.blob();
      const cd = res.headers.get('Content-Disposition') || '';
      const match = cd.match(/filename="([^"]+)"/);
      const fileName = match?.[1] || `ghoroa-backup-${new Date().toISOString().slice(0, 10)}.json`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
      setBackupNotice({
        type: 'ok',
        text: lang === 'bn' ? `ব্যাকআপ ডাউনলোড হয়েছে: ${fileName}` : `Backup downloaded: ${fileName}`,
      });
    } catch {
      setBackupNotice({ type: 'err', text: 'Network error while downloading backup.' });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupNotice(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const candidate = parsed?.data || parsed;
      if (!candidate?.brand || !Array.isArray(candidate?.orders) || !Array.isArray(candidate?.menuItems)) {
        setBackupNotice({
          type: 'err',
          text:
            lang === 'bn'
              ? 'সঠিক Ghoroa ব্যাকআপ JSON ফাইল নয়।'
              : 'This file is not a valid Ghoroa backup JSON.',
        });
        return;
      }
      setPendingRestore({
        rawText: text,
        fileName: file.name,
        ordersCount: candidate.orders.length,
        menuCount: candidate.menuItems.length,
        customersCount: candidate.customers ? Object.keys(candidate.customers).length : 0,
        exportedAt: parsed?.exportedAt,
      });
    } catch {
      setBackupNotice({
        type: 'err',
        text: lang === 'bn' ? 'JSON ফাইল পড়া যায়নি।' : 'Could not parse selected JSON file.',
      });
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setBackupBusy(true);
    setBackupNotice(null);
    try {
      const res = await fetch('/api/admin/backup', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/json',
        },
        body: pendingRestore.rawText,
      });
      const json = await res.json();
      if (!res.ok) {
        setBackupNotice({ type: 'err', text: json.error || 'Restore failed.' });
        return;
      }
      setPendingRestore(null);
      if (json.state && onStateRestored) {
        onStateRestored(json.state as AdminStatePayload);
      }
      setBackupNotice({
        type: 'ok',
        text:
          lang === 'bn'
            ? 'ব্যাকআপ সফলভাবে রিস্টোর হয়েছে। আগের ডেটার সেফটি কপি সংরক্ষিত আছে।'
            : 'Backup restored successfully. A pre-restore safety copy was saved.',
      });
    } catch {
      setBackupNotice({ type: 'err', text: 'Network error while restoring backup.' });
    } finally {
      setBackupBusy(false);
    }
  };

  const [brandName, setBrandName] = useState(brand.brandName);
  const [brandNameEn, setBrandNameEn] = useState(brand.brandNameEn);
  const [campusName, setCampusName] = useState(brand.campusName);
  const [helpline, setHelpline] = useState(brand.helpline);
  const [announcement, setAnnouncement] = useState(brand.announcement);
  const [announcementEn, setAnnouncementEn] = useState(brand.announcementEn || '');
  const [accentColor, setAccentColor] = useState(brand.accentColor);
  const [logoUrl, setLogoUrl] = useState(brand.logoUrl || '');

  const [eyebrow, setEyebrow] = useState(brand.hero.eyebrow);
  const [eyebrowBn, setEyebrowBn] = useState(brand.hero.eyebrowBn || '');
  const [headline, setHeadline] = useState(brand.hero.headline);
  const [headlineBn, setHeadlineBn] = useState(brand.hero.headlineBn);
  const [subheadline, setSubheadline] = useState(brand.hero.subheadline);
  const [subheadlineBn, setSubheadlineBn] = useState(brand.hero.subheadlineBn || '');
  const [ctaLabel, setCtaLabel] = useState(brand.hero.ctaLabel);
  const [ctaLabelBn, setCtaLabelBn] = useState(brand.hero.ctaLabelBn || '');
  const [highlightNote, setHighlightNote] = useState(brand.hero.highlightNote);
  const [highlightNoteBn, setHighlightNoteBn] = useState(brand.hero.highlightNoteBn || '');
  const [imageUrl, setImageUrl] = useState(brand.hero.imageUrl);

  // Our Story Studio state
  const [storyImageUrl, setStoryImageUrl] = useState(
    initialStory.imageUrl || brand.hero.imageUrl
  );
  const [storyEyebrowBn, setStoryEyebrowBn] = useState(initialStory.eyebrowBn);
  const [storyEyebrowEn, setStoryEyebrowEn] = useState(initialStory.eyebrowEn);
  const [storyHeadlineBn, setStoryHeadlineBn] = useState(initialStory.headlineBn);
  const [storyHeadlineEn, setStoryHeadlineEn] = useState(initialStory.headlineEn);
  const [storySubtitleBn, setStorySubtitleBn] = useState(initialStory.subtitleBn);
  const [storySubtitleEn, setStorySubtitleEn] = useState(initialStory.subtitleEn);
  const [storyParagraphsBn, setStoryParagraphsBn] = useState(
    (initialStory.paragraphsBn || []).join('\n\n')
  );
  const [storyParagraphsEn, setStoryParagraphsEn] = useState(
    (initialStory.paragraphsEn || []).join('\n\n')
  );
  const [storyHighlights, setStoryHighlights] = useState<StoryHighlight[]>(
    initialStory.highlights?.length >= 3
      ? initialStory.highlights.slice(0, 3)
      : FALLBACK_STORY.highlights
  );
  const [kitchenLocationBn, setKitchenLocationBn] = useState(initialStory.kitchenNoteBn);
  const [kitchenLocationEn, setKitchenLocationEn] = useState(initialStory.kitchenNoteEn);
  const [founderNoteBn, setFounderNoteBn] = useState(initialStory.founderSignoffBn);
  const [founderNoteEn, setFounderNoteEn] = useState(initialStory.founderSignoffEn);

  const [mfsAccounts, setMfsAccounts] = useState<MfsAccount[]>(brand.mfsAccounts);
  const [advanceMode, setAdvanceMode] = useState<AdvanceRuleMode>(brand.advancePolicy.mode);
  const [thresholdAmount, setThresholdAmount] = useState(
    String(brand.advancePolicy.thresholdAmount)
  );
  const [fixedAdvance, setFixedAdvance] = useState(String(brand.advancePolicy.fixedAdvance));
  const [percentAdvance, setPercentAdvance] = useState(String(brand.advancePolicy.percentAdvance));

  const updateMfs = (idx: number, patch: Partial<MfsAccount>) => {
    setMfsAccounts((prev) => prev.map((a, i) => (i === idx ? { ...a, ...patch } : a)));
  };

  const updateHighlight = (idx: number, patch: Partial<StoryHighlight>) => {
    setStoryHighlights((prev) => prev.map((h, i) => (i === idx ? { ...h, ...patch } : h)));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedBn = splitParagraphs(storyParagraphsBn);
    const parsedEn = splitParagraphs(storyParagraphsEn);

    await onRunAction(
      'update_brand_hero',
      {
        brandName,
        brandNameEn,
        campusName,
        helpline,
        announcement,
        announcementEn,
        accentColor,
        logoUrl,
        hero: {
          eyebrow,
          eyebrowBn,
          headline,
          headlineBn,
          subheadline,
          subheadlineBn,
          ctaLabel,
          ctaLabelBn,
          highlightNote,
          highlightNoteBn,
          imageUrl,
        },
        story: {
          eyebrowBn: storyEyebrowBn,
          eyebrowEn: storyEyebrowEn,
          headlineBn: storyHeadlineBn,
          headlineEn: storyHeadlineEn,
          subtitleBn: storySubtitleBn,
          subtitleEn: storySubtitleEn,
          imageUrl: storyImageUrl,
          paragraphsBn: parsedBn.length > 0 ? parsedBn : FALLBACK_STORY.paragraphsBn,
          paragraphsEn: parsedEn.length > 0 ? parsedEn : FALLBACK_STORY.paragraphsEn,
          highlights: storyHighlights,
          kitchenNoteBn: kitchenLocationBn,
          kitchenNoteEn: kitchenLocationEn,
          founderSignoffBn: founderNoteBn,
          founderSignoffEn: founderNoteEn,
        },
        mfsAccounts,
        advancePolicy: {
          mode: advanceMode,
          thresholdAmount: Number(thresholdAmount) || 0,
          fixedAdvance: Number(fixedAdvance) || 0,
          percentAdvance: Number(percentAdvance) || 0,
        },
      },
      lang === 'bn'
        ? 'লোগো, হিরো ব্যানার, আমাদের গল্প ও পেমেন্ট সেটিংস সেভ হয়েছে।'
        : 'Logo, Hero Banner, Our Story & MFS settings published live.'
    );
  };

  return (
    <>
    <form onSubmit={handleSave} className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            {lang === 'bn'
              ? 'লোগো, হিরো ব্যানার, আমাদের গল্প ও MFS স্টুডিও'
              : 'Brand Logo, Hero, Story & MFS Studio'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {lang === 'bn'
              ? 'সরাসরি ডিভাইস থেকে লোগো, হিরো ব্যানার ও আমাদের গল্পের ছবি আপলোড করুন এবং বাংলা-ইংলিশ টেক্সট লাইভ এডিট করুন।'
              : 'Upload your Brand Logo, Hero Banner & Our Story photos directly from your device and publish live across all pages.'}
          </p>
        </div>

        {canEdit && (
          <button
            type="submit"
            disabled={busy}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>
              {busy
                ? 'Saving…'
                : lang === 'bn'
                  ? 'সব পরিবর্তন সেভ করুন'
                  : 'Publish Changes Live'}
            </span>
          </button>
        )}
      </div>

      {/* Live Visual Navbar + Hero Preview Card */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {lang === 'bn' ? 'লাইভ নেভবার ও হিরো প্রিভিউ' : 'Live Header & Hero Preview'}
            </span>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-white border border-slate-200">
            <BrandLogo
              brandName={brandName || 'ঘরোয়া'}
              brandNameEn={brandNameEn || 'Ghoroa'}
              logoUrl={logoUrl}
              accentColor={accentColor}
              size="sm"
              showSubtitle
            />
          </div>
        </div>

        <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-6 space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 font-bn">
              {eyebrowBn || eyebrow}
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-bn leading-snug">
              {headlineBn || headline}
            </h2>
            <p className="text-xs text-slate-600 font-bn leading-relaxed">
              {subheadlineBn || subheadline}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <span
                className="px-4 py-2 rounded-xl text-white text-xs font-semibold font-bn"
                style={{ backgroundColor: accentColor }}
              >
                {ctaLabelBn || ctaLabel}
              </span>
              <span className="text-[11px] text-slate-500 font-bn">
                {highlightNoteBn || highlightNote}
              </span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
              <Image
                src={imageUrl || '/images/hero_bangladeshi_feast.jpg'}
                alt="Hero banner preview"
                fill
                sizes="(max-width: 1024px) 100vw, 480px"
                referrerPolicy="no-referrer"
                className="object-cover"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Section 1: Brand Logo Upload + Brand Identity & Announcements */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
        <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-700" />
          <span>{lang === 'bn' ? 'ব্র্যান্ড লোগো ও পরিচিতি' : 'Brand Logo & Identity'}</span>
        </h2>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4">
            <ImageUploadField
              value={logoUrl}
              onChange={setLogoUrl}
              authToken={authToken}
              lang={lang}
              disabled={!canEdit}
              allowRemove
              label={lang === 'bn' ? 'ব্র্যান্ড লোগো (PNG/WebP)' : 'Brand Logo (Upload from Device)'}
              recommendedSize="256 × 256 px (1:1)"
              aspectClass="aspect-square max-w-[190px]"
              helperText={
                lang === 'bn'
                  ? 'স্টোরফ্রন্ট, ট্র্যাকিং, আমাদের গল্প, অ্যাডমিন এবং PNG ইনভয়েসে এই লোগো সুন্দরভাবে দেখাবে।'
                  : 'Appears crisply across Storefront, Tracking, Story, Admin, and PNG customer invoices.'
              }
            />
          </div>

          <div className="lg:col-span-8 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Brand Name (BN)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-bn border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Brand Name (EN)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={brandNameEn}
                  onChange={(e) => setBrandNameEn(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Campus / Area
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={campusName}
                  onChange={(e) => setCampusName(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Helpline Phone
                </label>
                <input
                  type="tel"
                  disabled={!canEdit}
                  value={helpline}
                  onChange={(e) => setHelpline(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Top Announcement (Bangla)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={announcement}
                  onChange={(e) => setAnnouncement(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-bn border border-slate-200 rounded-xl"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Top Announcement (English)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={announcementEn}
                  onChange={(e) => setAnnouncementEn(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-medium text-slate-700 mr-1">Accent Color:</span>
              {ACCENT_PRESETS.map((preset) => (
                <button
                  key={preset.hex}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => setAccentColor(preset.hex)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                    accentColor.toLowerCase() === preset.hex.toLowerCase()
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-white/50"
                    style={{ backgroundColor: preset.hex }}
                  />
                  <span>{preset.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: Hero Photo Direct Upload & Bilingual Copy */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
        <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
          <Palette className="w-4 h-4 text-amber-700" />
          <span>{lang === 'bn' ? 'হিরো ব্যানার ছবি ও টেক্সট' : 'Hero Banner Photo & Copy'}</span>
        </h2>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5">
            <ImageUploadField
              value={imageUrl}
              onChange={setImageUrl}
              authToken={authToken}
              lang={lang}
              disabled={!canEdit}
              allowRemove={false}
              label={
                lang === 'bn'
                  ? 'হিরো ব্যানার ছবি (ডিভাইস থেকে আপলোড)'
                  : 'Hero Banner Photo (Upload from Device)'
              }
              recommendedSize="1600 × 1000 px (16:10)"
              aspectClass="aspect-[16/10]"
              helperText={
                lang === 'bn'
                  ? 'সেরা ফলাফলের জন্য ১৬:১০ ল্যান্ডস্কেপ খাবারের ছবি দিন (JPG, PNG, WebP)'
                  : 'Best results with 16:10 landscape food photography (JPG, PNG, WebP)'
              }
            />
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Headline (Bangla — Default Storefront)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={headlineBn}
                onChange={(e) => setHeadlineBn(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-bn border border-slate-200 rounded-xl"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Headline (English)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Eyebrow (Bangla)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={eyebrowBn}
                onChange={(e) => setEyebrowBn(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-bn border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Eyebrow (English)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={eyebrow}
                onChange={(e) => setEyebrow(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Subheadline (Bangla)
              </label>
              <textarea
                rows={2}
                disabled={!canEdit}
                value={subheadlineBn}
                onChange={(e) => setSubheadlineBn(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-sm font-bn border border-slate-200 rounded-xl"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Subheadline (English)
              </label>
              <textarea
                rows={2}
                disabled={!canEdit}
                value={subheadline}
                onChange={(e) => setSubheadline(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                CTA Button (BN)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={ctaLabelBn}
                onChange={(e) => setCtaLabelBn(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-bn border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                CTA Button (EN)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={ctaLabel}
                onChange={(e) => setCtaLabel(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Highlight Note (BN)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={highlightNoteBn}
                onChange={(e) => setHighlightNoteBn(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-bn border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Highlight Note (EN)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={highlightNote}
                onChange={(e) => setHighlightNote(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Section 3: Our Story ("আমাদের গল্প") Page Studio */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-amber-700" />
              <span>
                {lang === 'bn'
                  ? 'আমাদের গল্প (/story পেজ) স্টুডিও'
                  : 'Our Story (/story Page) Studio'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'bn'
                ? 'কাস্টমারদের "আমাদের গল্প" ট্যাবের ছবি, বর্ণনা ও ৩টি প্রতিশ্রুতি এখান থেকে এডিট করুন।'
                : 'Customize the photo, founding narrative, and 3 kitchen pillars shown on the public /story page.'}
            </p>
          </div>
          <Link
            href="/story"
            className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
          >
            <span>{lang === 'bn' ? '/story পেজ দেখুন' : 'Preview /story'}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 space-y-3">
            <ImageUploadField
              value={storyImageUrl}
              onChange={setStoryImageUrl}
              authToken={authToken}
              lang={lang}
              disabled={!canEdit}
              allowRemove={false}
              label={lang === 'bn' ? 'রান্নাঘর বা গল্পের ছবি' : 'Kitchen / Story Photo'}
              recommendedSize="1200 × 900 px (4:3)"
              aspectClass="aspect-[4/3]"
              helperText={
                lang === 'bn'
                  ? 'আপনার কিচেন, রান্না বা টিমের পরিষ্কার ছবি দিন।'
                  : 'Clean photo of your kitchen, home cooking, or team.'
              }
            />

            <div className="grid grid-cols-1 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kitchen Location (BN)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={kitchenLocationBn}
                  onChange={(e) => setKitchenLocationBn(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 text-base sm:text-xs font-bn border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kitchen Location (EN)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={kitchenLocationEn}
                  onChange={(e) => setKitchenLocationEn(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 text-base sm:text-xs border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Founder Sign-off (BN)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={founderNoteBn}
                  onChange={(e) => setFounderNoteBn(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 text-base sm:text-xs font-bn border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Founder Sign-off (EN)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={founderNoteEn}
                  onChange={(e) => setFounderNoteEn(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 text-base sm:text-xs border border-slate-200 rounded-xl"
                />
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Story Eyebrow (BN)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={storyEyebrowBn}
                  onChange={(e) => setStoryEyebrowBn(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-1.5 text-base sm:text-sm font-bn border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Story Eyebrow (EN)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={storyEyebrowEn}
                  onChange={(e) => setStoryEyebrowEn(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-1.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Story Headline (Bangla)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={storyHeadlineBn}
                  onChange={(e) => setStoryHeadlineBn(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-1.5 text-base sm:text-sm font-bn border border-slate-200 rounded-xl"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Story Headline (English)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={storyHeadlineEn}
                  onChange={(e) => setStoryHeadlineEn(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-1.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Short Intro (BN)
                </label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={storySubtitleBn}
                  onChange={(e) => setStorySubtitleBn(e.target.value)}
                  className="w-full px-3 py-2 text-base sm:text-xs font-bn border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Short Intro (EN)
                </label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={storySubtitleEn}
                  onChange={(e) => setStorySubtitleEn(e.target.value)}
                  className="w-full px-3 py-2 text-base sm:text-xs border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Story Paragraphs (Bangla — blank line separates paragraphs)
                </label>
                <textarea
                  rows={5}
                  disabled={!canEdit}
                  value={storyParagraphsBn}
                  onChange={(e) => setStoryParagraphsBn(e.target.value)}
                  className="w-full px-3 py-2 text-base sm:text-xs font-bn border border-slate-200 rounded-xl leading-relaxed"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Story Paragraphs (English — blank line separates paragraphs)
                </label>
                <textarea
                  rows={5}
                  disabled={!canEdit}
                  value={storyParagraphsEn}
                  onChange={(e) => setStoryParagraphsEn(e.target.value)}
                  className="w-full px-3 py-2 text-base sm:text-xs border border-slate-200 rounded-xl leading-relaxed"
                />
              </div>
            </div>

            {/* 3 Kitchen Promise Pillars */}
            <div className="pt-2 space-y-2.5">
              <div className="text-xs font-bold text-slate-800">
                {lang === 'bn' ? '৩টি রান্নাঘরের প্রতিশ্রুতি (Pillars)' : '3 Kitchen Promise Pillars'}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {storyHighlights.map((hl, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                  >
                    <div className="text-[11px] font-mono font-bold text-amber-800">
                      0{idx + 1}
                    </div>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={hl.titleBn}
                      onChange={(e) => updateHighlight(idx, { titleBn: e.target.value })}
                      placeholder="শিরোনাম (বাংলা)"
                      className="w-full px-2.5 py-1.5 text-xs font-bn font-semibold bg-white border border-slate-200 rounded-lg"
                    />
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={hl.titleEn}
                      onChange={(e) => updateHighlight(idx, { titleEn: e.target.value })}
                      placeholder="Title (EN)"
                      className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg"
                    />
                    <textarea
                      rows={2}
                      disabled={!canEdit}
                      value={hl.descriptionBn}
                      onChange={(e) => updateHighlight(idx, { descriptionBn: e.target.value })}
                      placeholder="সংক্ষিপ্ত বিবরণ (বাংলা)"
                      className="w-full px-2.5 py-1.5 text-xs font-bn bg-white border border-slate-200 rounded-lg"
                    />
                    <textarea
                      rows={2}
                      disabled={!canEdit}
                      value={hl.descriptionEn}
                      onChange={(e) => updateHighlight(idx, { descriptionEn: e.target.value })}
                      placeholder="Short description (EN)"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Section 4: MFS Accounts & Advance Payment Policy */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
          <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-amber-700" />
            <span>MFS Accounts (bKash / Nagad / Rocket)</span>
          </h2>
          <div className="space-y-3">
            {mfsAccounts.map((acc, idx) => (
              <div
                key={acc.provider}
                className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
              >
                <div className="sm:col-span-3 flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={acc.active}
                    onChange={(e) => updateMfs(idx, { active: e.target.checked })}
                    className="w-4 h-4 accent-amber-700"
                  />
                  <span className="text-xs font-bold text-slate-900">{acc.label}</span>
                </div>
                <input
                  type="tel"
                  disabled={!canEdit}
                  value={acc.number}
                  onChange={(e) => updateMfs(idx, { number: e.target.value })}
                  className="sm:col-span-5 min-h-[38px] px-2.5 py-1.5 text-base sm:text-xs font-mono border border-slate-200 rounded-lg bg-white"
                />
                <select
                  disabled={!canEdit}
                  value={acc.accountType}
                  onChange={(e) =>
                    updateMfs(idx, {
                      accountType: e.target.value === 'Merchant' ? 'Merchant' : 'Personal',
                    })
                  }
                  className="sm:col-span-4 min-h-[38px] px-2.5 py-1.5 text-base sm:text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Personal">Personal</option>
                  <option value="Merchant">Merchant</option>
                </select>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
          <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            <span>Advance Payment Policy</span>
          </h2>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Policy Mode</label>
              <select
                disabled={!canEdit}
                value={advanceMode}
                onChange={(e) => setAdvanceMode(e.target.value as AdvanceRuleMode)}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl bg-white"
              >
                <option value="cod_only">Full Cash on Delivery (No Default Advance)</option>
                <option value="fixed">Fixed Advance on All Orders</option>
                <option value="threshold_fixed">Fixed Advance Above Threshold</option>
                <option value="threshold_percent">Percentage Advance Above Threshold</option>
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Threshold (৳)
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={!canEdit}
                  value={thresholdAmount}
                  onChange={(e) => setThresholdAmount(e.target.value)}
                  className="w-full min-h-[42px] px-2.5 py-1.5 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Fixed Adv (৳)
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={!canEdit}
                  value={fixedAdvance}
                  onChange={(e) => setFixedAdvance(e.target.value)}
                  className="w-full min-h-[42px] px-2.5 py-1.5 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Percent (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  disabled={!canEdit}
                  value={percentAdvance}
                  onChange={(e) => setPercentAdvance(e.target.value)}
                  className="w-full min-h-[42px] px-2.5 py-1.5 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </form>

    {/* 1-Click Data Backup & Safe Restore (outside form) */}
    <section className="mt-6 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
            <Database className="w-4 h-4 text-slate-700" />
            <span>{lang === 'bn' ? 'ডেটা ব্যাকআপ ও রিস্টোর (JSON)' : 'Data Backup & Restore (JSON)'}</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {lang === 'bn'
              ? 'সব অর্ডার, মেনু, কাস্টমার, প্রোমো ও হিসাব এক ক্লিকে ব্যাকআপ নিন বা পুরোনো ফাইল রিস্টোর করুন।'
              : 'Download a full snapshot of orders, menu, customers, promos, and accounts or safely restore an earlier JSON file.'}
          </p>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => void handleDownloadBackup()}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'ব্যাকআপ ডাউনলোড' : 'Download Backup'}</span>
            </button>
            <label className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'রিস্টোর ফাইল নির্বাচন' : 'Restore JSON'}</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleSelectRestoreFile(e)}
                className="hidden"
                disabled={backupBusy}
              />
            </label>
          </div>
        )}
      </div>

      {backupNotice && (
        <div
          className={`px-3.5 py-2.5 rounded-xl text-xs font-medium border ${
            backupNotice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {backupNotice.text}
        </div>
      )}

      {pendingRestore && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3">
          <div className="text-xs text-amber-950 space-y-1">
            <div className="font-bold">
              {lang === 'bn' ? 'রিস্টোর নিশ্চিত করুন:' : 'Confirm Backup Restore:'}{' '}
              <span className="font-mono">{pendingRestore.fileName}</span>
            </div>
            <div className="font-mono text-[11px] text-amber-900">
              {pendingRestore.ordersCount} orders · {pendingRestore.menuCount} dishes ·{' '}
              {pendingRestore.customersCount} customers
              {pendingRestore.exportedAt
                ? ` · Exported ${new Date(pendingRestore.exportedAt).toLocaleString()}`
                : ''}
            </div>
            <p className="text-[11px] text-amber-900/90">
              {lang === 'bn'
                ? 'বর্তমান ডেটা প্রতিস্থাপিত হবে, তবে একটি সেফটি কপি সার্ভারে সংরক্ষণ করা থাকবে।'
                : 'Current live data will be replaced. A pre-restore safety snapshot is kept automatically.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => void handleConfirmRestore()}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {backupBusy
                ? lang === 'bn'
                  ? 'রিস্টোর হচ্ছে…'
                  : 'Restoring…'
                : lang === 'bn'
                  ? 'হ্যাঁ, রিস্টোর করুন'
                  : 'Confirm Restore'}
            </button>
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => setPendingRestore(null)}
              className="min-h-[38px] px-4 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
            >
              {lang === 'bn' ? 'বাতিল' : 'Cancel'}
            </button>
          </div>
        </div>
      )}
    </section>
    </>
  );
}
