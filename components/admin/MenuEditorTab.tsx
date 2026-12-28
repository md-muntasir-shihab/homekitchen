'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import {
  Check,
  Edit3,
  FolderPlus,
  Plus,
  Save,
  Tag,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  calculateLinearUnitPrice,
  formatHalfStep,
  formatTaka,
  getUnitSingularName,
  normalizeStepQuantity,
} from '@/lib/numerals';
import type {
  MealSlot,
  MenuCategoryConfig,
  MenuItem,
  MenuUnitType,
} from '@/lib/types';
import ImageUploadField from './ImageUploadField';
import type { AdminActionRunner, AdminLang } from './types';

interface MenuEditorTabProps {
  menuItems: MenuItem[];
  categories: MenuCategoryConfig[];
  slots: MealSlot[];
  authToken: string;
  canEdit: boolean;
  busy: boolean;
  lang: AdminLang;
  onRunAction: AdminActionRunner;
}

interface DishFormState {
  id: string;
  nameEn: string;
  nameBn: string;
  description: string;
  descriptionBn: string;
  category: string;
  photoUrl: string;
  unitType: MenuUnitType;
  baseUnitPrice: number;
  unitCost: string;
  allowHalfStep: boolean;
  minQuantity: number;
  maxQuantity: number;
  recommendedText: string;
  packagingFee: number;
  mandatoryAdvance: boolean;
  mandatoryAdvanceAmount: number;
  active: boolean;
  slotIds: string[];
}

function makeEmptyDishForm(categories: MenuCategoryConfig[], slots: MealSlot[]): DishFormState {
  return {
    id: '',
    nameEn: '',
    nameBn: '',
    description: '',
    descriptionBn: '',
    category: categories[0]?.slug || 'chicken',
    photoUrl: '',
    unitType: 'piece',
    baseUnitPrice: 100,
    unitCost: '',
    allowHalfStep: true,
    minQuantity: 0.5,
    maxQuantity: 10,
    recommendedText: '0.5, 1, 1.5, 2',
    packagingFee: 10,
    mandatoryAdvance: false,
    mandatoryAdvanceAmount: 50,
    active: true,
    slotIds: slots.map((s) => s.id),
  };
}

function makeDishFormFromItem(item: MenuItem): DishFormState {
  return {
    id: item.id,
    nameEn: item.nameEn,
    nameBn: item.nameBn,
    description: item.description,
    descriptionBn: item.descriptionBn || '',
    category: item.category,
    photoUrl: item.photoUrl,
    unitType: item.unitType,
    baseUnitPrice: item.baseUnitPrice,
    unitCost: item.unitCost !== undefined && Number.isFinite(item.unitCost) ? String(item.unitCost) : '',
    allowHalfStep: item.allowHalfStep,
    minQuantity: item.minQuantity,
    maxQuantity: item.maxQuantity,
    recommendedText: (item.recommendedAmounts || [0.5, 1, 1.5, 2]).join(', '),
    packagingFee: item.packagingFee,
    mandatoryAdvance: item.mandatoryAdvance,
    mandatoryAdvanceAmount: item.mandatoryAdvanceAmount,
    active: item.active,
    slotIds: item.slotIds,
  };
}

export default function MenuEditorTab({
  menuItems,
  categories,
  slots,
  authToken,
  canEdit,
  busy,
  lang,
  onRunAction,
}: MenuEditorTabProps) {
  const [catFilter, setCatFilter] = useState<string>('all');
  const [dishModalOpen, setDishModalOpen] = useState(false);
  const [form, setForm] = useState<DishFormState>(() => makeEmptyDishForm(categories, slots));

  // Category Manager Modal State
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCatId, setEditingCatId] = useState('');
  const [catNameEn, setCatNameEn] = useState('');
  const [catNameBn, setCatNameBn] = useState('');

  useEffect(() => {
    if (!dishModalOpen && !catModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDishModalOpen(false);
        setCatModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dishModalOpen, catModalOpen]);

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.sortOrder - b.sortOrder),
    [categories]
  );

  const categoryNameMap = useMemo(() => {
    const map: Record<string, { en: string; bn: string }> = {};
    for (const c of categories) {
      map[c.slug] = { en: c.nameEn, bn: c.nameBn };
    }
    return map;
  }, [categories]);

  const filteredItems = useMemo(() => {
    if (catFilter === 'all') return menuItems;
    return menuItems.filter((m) => m.category === catFilter);
  }, [menuItems, catFilter]);

  const openAddDish = () => {
    setForm(makeEmptyDishForm(sortedCategories, slots));
    setDishModalOpen(true);
  };

  const openEditDish = (item: MenuItem) => {
    setForm(makeDishFormFromItem(item));
    setDishModalOpen(true);
  };

  const parsedRecommended = useMemo(() => {
    const minVal = form.allowHalfStep ? 0.5 : 1;
    const raw = form.recommendedText
      .split(/[,;\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= minVal)
      .map((n) => normalizeStepQuantity(n, form.allowHalfStep, minVal, form.maxQuantity || 10));
    const unique = Array.from(new Set(raw)).sort((a, b) => a - b);
    return unique.length > 0 ? unique : form.allowHalfStep ? [0.5, 1, 1.5, 2] : [1, 2, 3];
  }, [form.recommendedText, form.allowHalfStep, form.maxQuantity]);

  const handleSaveDish = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onRunAction(
      'upsert_menu_item',
      {
        id: form.id || undefined,
        nameEn: form.nameEn.trim(),
        nameBn: form.nameBn.trim() || form.nameEn.trim(),
        description: form.description.trim(),
        descriptionBn: form.descriptionBn.trim(),
        category: form.category,
        photoUrl: form.photoUrl,
        unitType: form.unitType,
        baseUnitPrice: Number(form.baseUnitPrice) || 50,
        unitCost:
          form.unitCost.trim() === ''
            ? undefined
            : Math.max(0, Number(form.unitCost) || 0),
        allowHalfStep: form.allowHalfStep,
        minQuantity: form.allowHalfStep ? Math.max(0.5, form.minQuantity) : Math.max(1, Math.round(form.minQuantity)),
        maxQuantity: Math.max(1, form.maxQuantity),
        recommendedAmounts: parsedRecommended,
        packagingFee: Number(form.packagingFee) || 0,
        mandatoryAdvance: form.mandatoryAdvance,
        mandatoryAdvanceAmount: Number(form.mandatoryAdvanceAmount) || 50,
        active: form.active,
        slotIds: form.slotIds.length > 0 ? form.slotIds : slots.map((s) => s.id),
      },
      form.id
        ? lang === 'bn'
          ? 'ডিশ আপডেট হয়েছে।'
          : 'Dish updated.'
        : lang === 'bn'
          ? 'নতুন ডিশ যোগ হয়েছে।'
          : 'New dish added to menu.'
    );
    if (ok) setDishModalOpen(false);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catNameEn.trim()) return;
    const ok = await onRunAction(
      'upsert_category',
      {
        id: editingCatId || undefined,
        nameEn: catNameEn.trim(),
        nameBn: catNameBn.trim() || catNameEn.trim(),
      },
      editingCatId
        ? lang === 'bn'
          ? 'ক্যাটাগরি আপডেট হয়েছে।'
          : 'Category updated.'
        : lang === 'bn'
          ? 'নতুন ক্যাটাগরি তৈরি হয়েছে।'
          : 'Custom category created.'
    );
    if (ok) {
      setEditingCatId('');
      setCatNameEn('');
      setCatNameBn('');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            {lang === 'bn' ? 'মেনু' : 'Menu'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {lang === 'bn'
              ? 'ডিশ যোগ বা এডিট করুন, সরাসরি ডিভাইস থেকে ছবি আপলোড করুন এবং নিজের মতো ক্যাটাগরি তৈরি করুন।'
              : 'Manage dishes, upload photos directly from your device, and organize custom storefront categories.'}
          </p>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCatModalOpen(true)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FolderPlus className="w-4 h-4 text-amber-700" />
              <span>{lang === 'bn' ? 'ক্যাটাগরি ম্যানেজ' : 'Manage Categories'}</span>
            </button>
            <button
              type="button"
              onClick={openAddDish}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{lang === 'bn' ? 'নতুন ডিশ যোগ করুন' : 'Add Dish'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Category Filter Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setCatFilter('all')}
          className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
            catFilter === 'all'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          {lang === 'bn' ? `সব ডিশ (${menuItems.length})` : `All Dishes (${menuItems.length})`}
        </button>
        {sortedCategories.map((cat) => {
          const count = menuItems.filter((m) => m.category === cat.slug).length;
          const active = catFilter === cat.slug;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCatFilter(cat.slug)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {lang === 'bn' ? cat.nameBn : cat.nameEn}{' '}
              <span className="opacity-70 font-mono">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Dish Catalog Grid */}
      {filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
          {lang === 'bn' ? 'এই ক্যাটাগরিতে এখনো কোনো ডিশ নেই।' : 'No dishes in this category yet.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredItems.map((item) => {
            const unitLabel = getUnitSingularName(item.unitType);
            const catLabel = categoryNameMap[item.category];
            return (
              <article
                key={item.id}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-row hover:border-slate-300 transition-colors"
              >
                <div className="relative w-28 sm:w-36 shrink-0 bg-slate-100">
                  {item.photoUrl ? (
                    <Image
                      src={item.photoUrl}
                      alt={item.nameEn}
                      fill
                      sizes="150px"
                      referrerPolicy="no-referrer"
                      className="object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-400">
                      <UtensilsCrossed className="w-6 h-6" />
                    </div>
                  )}
                </div>

                <div className="flex-1 min-w-0 p-3.5 sm:p-4 flex flex-col justify-between gap-2.5">
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-slate-900 truncate">{item.nameEn}</h3>
                        <p className="text-xs text-slate-500 font-bn truncate">{item.nameBn}</p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${
                          item.active
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-slate-100 text-slate-500 border border-slate-200'
                        }`}
                      >
                        {item.active ? 'Live' : 'Hidden'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600">
                      <span className="font-mono font-bold text-slate-900">
                        {formatTaka(item.baseUnitPrice)} / {unitLabel.en.toLowerCase()}
                      </span>
                      <span>·</span>
                      <span>{catLabel ? (lang === 'bn' ? catLabel.bn : catLabel.en) : item.category}</span>
                      <span>·</span>
                      <span className="font-mono">
                        {item.allowHalfStep ? '0.5-step' : 'Whole unit'}
                      </span>
                    </div>
                    {item.unitCost !== undefined && Number.isFinite(item.unitCost) && (
                      <div className="text-[10px] font-mono text-emerald-800 bg-emerald-50 border border-emerald-200/80 rounded-md px-2 py-0.5 inline-flex items-center gap-1.5">
                        <span>Cost {formatTaka(item.unitCost)}</span>
                        <span>·</span>
                        <span>
                          Margin{' '}
                          {item.baseUnitPrice > 0
                            ? `${Math.round(
                                ((item.baseUnitPrice - item.unitCost) / item.baseUnitPrice) * 100
                              )}%`
                            : '0%'}
                        </span>
                      </div>
                    )}
                  </div>

                  {canEdit && (
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => openEditDish(item)}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-amber-700" />
                        <span>{lang === 'bn' ? 'এডিট' : 'Edit'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          onRunAction(
                            'delete_menu_item',
                            { id: item.id },
                            `Removed "${item.nameEn}" from menu.`
                          )
                        }
                        aria-label={`Delete ${item.nameEn}`}
                        className="min-h-[36px] w-9 rounded-lg border border-slate-200 hover:border-red-200 hover:bg-red-50 text-slate-400 hover:text-red-600 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Spacious Edit / Add Dish Popup Modal */}
      {dishModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={() => setDishModalOpen(false)}
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
          />
          <form
            onSubmit={handleSaveDish}
            className="relative z-10 w-full sm:max-w-2xl max-h-[92vh] bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {form.id
                    ? lang === 'bn'
                      ? 'ডিশ এডিট করুন'
                      : 'Edit Dish'
                    : lang === 'bn'
                      ? 'নতুন ডিশ যোগ করুন'
                      : 'Add New Dish'}
                </h2>
                <p className="text-xs text-slate-500">
                  {lang === 'bn'
                    ? 'ছবি, নাম, ক্যাটাগরি এবং দাম সুন্দরভাবে সাজিয়ে সেভ করুন।'
                    : 'Organize dish photo, bilingual details, category, and linear pricing.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDishModalOpen(false)}
                className="w-9 h-9 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Organized Sections */}
            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {/* Section 1: Direct Photo Upload (NO URL input!) */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  1. {lang === 'bn' ? 'ডিশের ছবি (ডিভাইস থেকে আপলোড)' : 'Dish Photo'}
                </div>
                <ImageUploadField
                  value={form.photoUrl}
                  onChange={(url) => setForm((f) => ({ ...f, photoUrl: url }))}
                  authToken={authToken}
                  lang={lang}
                  label={lang === 'bn' ? 'খাবারের ছবি' : 'Upload Dish Photo'}
                  recommendedSize="800 × 600 px (4:3)"
                  helperText={
                    lang === 'bn'
                      ? 'খাবারটি ছবির মাঝখানে রাখুন যেন ফোন ও ডেক্সটপে সুন্দর দেখায় · JPG, PNG, WebP'
                      : 'Center the dish in a 4:3 frame for crisp display on phones & desktops'
                  }
                  aspectClass="aspect-[4/3]"
                />
              </div>

              {/* Section 2: Dish Identity & Category */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  2. {lang === 'bn' ? 'নাম, বিবরণ ও ক্যাটাগরি' : 'Identity & Category'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      English Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.nameEn}
                      onChange={(e) => setForm((f) => ({ ...f, nameEn: e.target.value }))}
                      placeholder="e.g. Homestyle Beef Bhuna"
                      className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      বাংলা নাম (Bangla Name)
                    </label>
                    <input
                      type="text"
                      value={form.nameBn}
                      onChange={(e) => setForm((f) => ({ ...f, nameBn: e.target.value }))}
                      placeholder="যেমন: গরুর মাংস ভুনা"
                      className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-bn border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Category *
                    </label>
                    <select
                      value={form.category}
                      onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                      className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl bg-white"
                    >
                      {sortedCategories.map((c) => (
                        <option key={c.id} value={c.slug}>
                          {c.nameEn} ({c.nameBn})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Unit Type
                    </label>
                    <select
                      value={form.unitType}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, unitType: e.target.value as MenuUnitType }))
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl bg-white"
                    >
                      <option value="piece">Piece (পিস)</option>
                      <option value="plate">Plate (প্লেট)</option>
                      <option value="bowl">Bowl (বাটি)</option>
                      <option value="box">Box (বক্স)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Description (Bangla — shown by default on storefront)
                    </label>
                    <textarea
                      rows={2}
                      value={form.descriptionBn}
                      onChange={(e) => setForm((f) => ({ ...f, descriptionBn: e.target.value }))}
                      placeholder="খাবারের সংক্ষিপ্ত বিবরণ…"
                      className="w-full px-3 py-2 text-base sm:text-sm font-bn border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Description (English)
                    </label>
                    <textarea
                      rows={2}
                      value={form.description}
                      onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                      placeholder="Short homestyle description…"
                      className="w-full px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Pricing & Portion Rules */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  3. {lang === 'bn' ? 'দাম ও পরিমাণ সেটিংস' : 'Pricing & Portions'}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      1.0 Unit Price (৳) *
                    </label>
                    <input
                      type="number"
                      required
                      min={5}
                      value={form.baseUnitPrice}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, baseUnitPrice: Number(e.target.value) || 0 }))
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Unit Cost (৳)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      placeholder="Optional"
                      value={form.unitCost}
                      onChange={(e) => setForm((f) => ({ ...f, unitCost: e.target.value }))}
                      className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Packaging (৳)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={form.packagingFee}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, packagingFee: Number(e.target.value) || 0 }))
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Min Qty
                    </label>
                    <input
                      type="number"
                      step={form.allowHalfStep ? 0.5 : 1}
                      min={form.allowHalfStep ? 0.5 : 1}
                      value={form.minQuantity}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, minQuantity: Number(e.target.value) || 1 }))
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Max Qty
                    </label>
                    <input
                      type="number"
                      step={1}
                      min={1}
                      max={20}
                      value={form.maxQuantity}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, maxQuantity: Number(e.target.value) || 10 }))
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <label className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-2.5 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.allowHalfStep}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setForm((f) => ({
                          ...f,
                          allowHalfStep: next,
                          minQuantity: next ? 0.5 : 1,
                          recommendedText: next ? '0.5, 1, 1.5, 2' : '1, 2, 3',
                        }));
                      }}
                      className="w-4 h-4 accent-amber-700"
                    />
                    <span>Allow 0.5-Step Portions (0.5, 1.5, 2.5…)</span>
                  </label>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Quick Portion Chips (comma separated)
                    </label>
                    <input
                      type="text"
                      value={form.recommendedText}
                      onChange={(e) => setForm((f) => ({ ...f, recommendedText: e.target.value }))}
                      className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>

                {/* Live Linear Pricing & Margin Preview */}
                <div className="space-y-2">
                  <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200/70 flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-amber-950">Live Price Preview:</span>
                    {parsedRecommended.map((amt) => (
                      <span
                        key={amt}
                        className="px-2 py-0.5 rounded-md bg-white border border-amber-200 font-mono text-slate-800"
                      >
                        {formatHalfStep(amt)} = {formatTaka(calculateLinearUnitPrice(form.baseUnitPrice, amt))}
                      </span>
                    ))}
                  </div>
                  {form.unitCost.trim() !== '' && Number.isFinite(Number(form.unitCost)) && (() => {
                    const cost = Math.max(0, Number(form.unitCost));
                    const sell = Number(form.baseUnitPrice) || 0;
                    const profit = sell - cost;
                    const marginPct = sell > 0 ? Math.round((profit / sell) * 100) : 0;
                    return (
                      <div
                        className={`p-2.5 rounded-xl border text-xs font-mono flex flex-wrap items-center gap-x-2 gap-y-1 ${
                          profit >= 0
                            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                            : 'bg-red-50 border-red-200 text-red-900'
                        }`}
                      >
                        <span className="font-sans font-semibold">Profit Preview:</span>
                        <span>Selling {formatTaka(sell)}</span>
                        <span>− Cost {formatTaka(cost)}</span>
                        <span>=</span>
                        <span className="font-bold">
                          {formatTaka(profit)} · {marginPct}% margin
                        </span>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Section 4: Meal Slots & Availability */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  4. {lang === 'bn' ? 'স্লট ও অ্যাডভান্স রুল' : 'Availability & Advance Rule'}
                </div>

                <div className="flex flex-wrap gap-2">
                  {slots.map((slot) => {
                    const checked = form.slotIds.includes(slot.id);
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            slotIds: checked
                              ? f.slotIds.filter((id) => id !== slot.id)
                              : [...f.slotIds, slot.id],
                          }))
                        }
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                          checked
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" />}
                        <span>{slot.title}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-2.5 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.active}
                      onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))}
                      className="w-4 h-4 accent-emerald-700"
                    />
                    <span>Show Dish Live on Storefront</span>
                  </label>

                  <div className="flex items-center gap-2">
                    <label className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={form.mandatoryAdvance}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, mandatoryAdvance: e.target.checked }))
                        }
                        className="w-4 h-4 accent-amber-700"
                      />
                      <span>Mandatory Advance</span>
                    </label>
                    {form.mandatoryAdvance && (
                      <input
                        type="number"
                        min={10}
                        value={form.mandatoryAdvanceAmount}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            mandatoryAdvanceAmount: Number(e.target.value) || 50,
                          }))
                        }
                        aria-label="Mandatory advance amount"
                        className="w-24 min-h-[44px] px-2.5 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                      />
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setDishModalOpen(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                {lang === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{busy ? 'Saving…' : lang === 'bn' ? 'ডিশ সেভ করুন' : 'Save Dish'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Custom Category Manager Popup Modal */}
      {catModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={() => setCatModalOpen(false)}
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
          />
          <div className="relative z-10 w-full sm:max-w-lg max-h-[90vh] bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                  <Tag className="w-4 h-4 text-amber-700" />
                  <span>{lang === 'bn' ? 'কাস্টম ক্যাটাগরি ম্যানেজার' : 'Manage Menu Categories'}</span>
                </h2>
                <p className="text-xs text-slate-500">
                  {lang === 'bn'
                    ? 'নতুন ক্যাটাগরি তৈরি করলে সরাসরি স্টোরফ্রন্টে ফিল্টার হিসেবে দেখাবে।'
                    : 'Create or rename categories — they appear live on your customer storefront.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="w-9 h-9 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Create / Edit Form */}
              <form
                onSubmit={handleSaveCategory}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <div className="text-xs font-bold text-slate-800">
                  {editingCatId
                    ? lang === 'bn'
                      ? 'ক্যাটাগরি এডিট করুন'
                      : 'Edit Category'
                    : lang === 'bn'
                      ? 'নতুন ক্যাটাগরি তৈরি করুন'
                      : 'Create New Category'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    placeholder="English Name (e.g. Drinks)"
                    value={catNameEn}
                    onChange={(e) => setCatNameEn(e.target.value)}
                    className="min-h-[42px] px-3 py-2 text-base sm:text-xs border border-slate-200 rounded-xl bg-white"
                  />
                  <input
                    type="text"
                    placeholder="বাংলা নাম (যেমন: পানীয়)"
                    value={catNameBn}
                    onChange={(e) => setCatNameBn(e.target.value)}
                    className="min-h-[42px] px-3 py-2 text-base sm:text-xs font-bn border border-slate-200 rounded-xl bg-white"
                  />
                </div>
                <div className="flex items-center justify-end gap-2">
                  {editingCatId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCatId('');
                        setCatNameEn('');
                        setCatNameBn('');
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[38px] px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{editingCatId ? 'Update Category' : 'Add Category'}</span>
                  </button>
                </div>
              </form>

              {/* Existing Categories List */}
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {sortedCategories.map((c) => {
                  const dishCount = menuItems.filter((m) => m.category === c.slug).length;
                  return (
                    <div
                      key={c.id}
                      className="px-4 py-3 flex items-center justify-between gap-2 bg-white"
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          {c.nameEn}{' '}
                          <span className="font-bn font-normal text-slate-500">· {c.nameBn}</span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">
                          slug: {c.slug} · {dishCount} dishes
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCatId(c.id);
                            setCatNameEn(c.nameEn);
                            setCatNameBn(c.nameBn);
                          }}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                        >
                          Edit
                        </button>
                        {sortedCategories.length > 1 && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              onRunAction(
                                'delete_category',
                                { id: c.id },
                                `Removed category "${c.nameEn}".`
                              )
                            }
                            aria-label={`Delete ${c.nameEn}`}
                            className="min-h-[34px] w-8 rounded-lg border border-slate-200 hover:border-red-200 hover:bg-red-50 text-slate-400 hover:text-red-600 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
