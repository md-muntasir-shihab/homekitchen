'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckSquare,
  Clock,
  Edit3,
  Lock,
  MapPin,
  Plus,
  RefreshCw,
  Save,
  Search,
  Square,
  Tag,
  Trash2,
  Unlock,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { formatTaka } from '@/lib/numerals';
import type {
  DeliveryZone,
  MealSlot,
  MealType,
  MenuItem,
  PromoCode,
  PromoDiscountType,
  SlotStatus,
} from '@/lib/types';
import type { AdminActionRunner, AdminLang } from './types';

interface SlotsZonesTabProps {
  slots: MealSlot[];
  zones: DeliveryZone[];
  menuItems: MenuItem[];
  promoCodes?: PromoCode[];
  canEdit: boolean;
  busy: boolean;
  lang: AdminLang;
  onRunAction: AdminActionRunner;
}

function isoToLocalDatetimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function makeOffsetLocalDatetime(minutesFromNow: number): string {
  return isoToLocalDatetimeInput(new Date(Date.now() + minutesFromNow * 60_000).toISOString());
}

export default function SlotsZonesTab({
  slots,
  zones,
  menuItems,
  promoCodes = [],
  canEdit,
  busy,
  lang,
  onRunAction,
}: SlotsZonesTabProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Slot Modal State
  const [slotModalOpen, setSlotModalOpen] = useState(false);
  const [slotId, setSlotId] = useState('');
  const [slotTitle, setSlotTitle] = useState('');
  const [slotTitleBn, setSlotTitleBn] = useState('');
  const [slotMealType, setSlotMealType] = useState<MealType>('lunch');
  const [slotStatus, setSlotStatus] = useState<SlotStatus>('open');
  const [slotCutoffLocal, setSlotCutoffLocal] = useState('');
  const [slotDeliveryStart, setSlotDeliveryStart] = useState('13:15');
  const [slotDeliveryEnd, setSlotDeliveryEnd] = useState('14:15');
  const [slotMaxCap, setSlotMaxCap] = useState('50');
  const [slotAutoResetDaily, setSlotAutoResetDaily] = useState(false);
  const [slotDailyCutoffTime, setSlotDailyCutoffTime] = useState('11:30');
  const [selectedDishIds, setSelectedDishIds] = useState<string[]>([]);
  const [dishSearch, setDishSearch] = useState('');

  // Zone Modal State
  const [zoneModalOpen, setZoneModalOpen] = useState(false);
  const [zoneId, setZoneId] = useState('');
  const [zoneCode, setZoneCode] = useState('');
  const [zoneName, setZoneName] = useState('');
  const [zoneNameBn, setZoneNameBn] = useState('');
  const [zoneFee, setZoneFee] = useState('20');
  const [zoneFreeMin, setZoneFreeMin] = useState('3');
  const [zoneActive, setZoneActive] = useState(true);

  // Promo Code Modal State
  const [promoModalOpen, setPromoModalOpen] = useState(false);
  const [promoId, setPromoId] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [promoDescEn, setPromoDescEn] = useState('');
  const [promoDescBn, setPromoDescBn] = useState('');
  const [promoType, setPromoType] = useState<PromoDiscountType>('fixed');
  const [promoValue, setPromoValue] = useState('30');
  const [promoMinOrder, setPromoMinOrder] = useState('150');
  const [promoMaxDiscount, setPromoMaxDiscount] = useState('');
  const [promoUsageLimit, setPromoUsageLimit] = useState('');
  const [promoExpiresAt, setPromoExpiresAt] = useState('');
  const [promoFirstOnly, setPromoFirstOnly] = useState(false);
  const [promoActive, setPromoActive] = useState(true);

  const filteredModalDishes = useMemo(() => {
    const q = dishSearch.trim().toLowerCase();
    if (!q) return menuItems;
    return menuItems.filter(
      (m) =>
        m.nameEn.toLowerCase().includes(q) ||
        m.nameBn.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
    );
  }, [menuItems, dishSearch]);

  const openEditSlot = (slot: MealSlot) => {
    setSlotId(slot.id);
    setSlotTitle(slot.title);
    setSlotTitleBn(slot.titleBn);
    setSlotMealType(slot.mealType);
    setSlotStatus(slot.status);
    setSlotCutoffLocal(isoToLocalDatetimeInput(slot.cutoffIso));
    setSlotDeliveryStart(slot.deliveryStartTime || '13:15');
    setSlotDeliveryEnd(slot.deliveryEndTime || '14:15');
    setSlotMaxCap(String(slot.maxCapacity));
    setSlotAutoResetDaily(Boolean(slot.autoResetDaily));
    setSlotDailyCutoffTime(slot.dailyCutoffTime || '11:30');
    setSelectedDishIds(menuItems.filter((m) => m.slotIds.includes(slot.id)).map((m) => m.id));
    setDishSearch('');
    setSlotModalOpen(true);
  };

  const openNewSlot = () => {
    setSlotId('');
    setSlotTitle('');
    setSlotTitleBn('');
    setSlotMealType('lunch');
    setSlotStatus('open');
    setSlotCutoffLocal(makeOffsetLocalDatetime(180));
    setSlotDeliveryStart('13:15');
    setSlotDeliveryEnd('14:15');
    setSlotMaxCap('50');
    setSlotAutoResetDaily(false);
    setSlotDailyCutoffTime('11:30');
    setSelectedDishIds(menuItems.filter((m) => m.active).map((m) => m.id));
    setDishSearch('');
    setSlotModalOpen(true);
  };

  const toggleDish = (id: string) => {
    setSelectedDishIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    const cutoffIso = slotCutoffLocal
      ? new Date(slotCutoffLocal).toISOString()
      : new Date(Date.now() + 180 * 60_000).toISOString();

    const ok = await onRunAction(
      'upsert_slot',
      {
        id: slotId || undefined,
        title: slotTitle.trim(),
        titleBn: slotTitleBn.trim() || slotTitle.trim(),
        mealType: slotMealType,
        status: slotStatus,
        cutoffIso,
        deliveryStartTime: slotDeliveryStart,
        deliveryEndTime: slotDeliveryEnd,
        maxCapacity: Number(slotMaxCap) || 40,
        autoResetDaily: slotAutoResetDaily,
        dailyCutoffTime: slotDailyCutoffTime,
        dishIds: selectedDishIds,
      },
      lang === 'bn'
        ? `মিল স্লট ও ${selectedDishIds.length}টি খাবার আপডেট হয়েছে।`
        : `Meal slot & ${selectedDishIds.length} assigned dishes saved.`
    );
    if (ok) setSlotModalOpen(false);
  };

  const quickReopenSlot = async (slot: MealSlot, extraMinutes: number) => {
    const newCutoffIso = new Date(Date.now() + extraMinutes * 60_000).toISOString();
    await onRunAction(
      'upsert_slot',
      {
        id: slot.id,
        title: slot.title,
        titleBn: slot.titleBn,
        mealType: slot.mealType,
        status: 'open',
        cutoffIso: newCutoffIso,
        deliveryStartTime: slot.deliveryStartTime,
        deliveryEndTime: slot.deliveryEndTime,
        deliveryWindow: slot.deliveryWindow,
        maxCapacity: slot.maxCapacity,
      },
      `Re-opened "${slot.title}" for +${extraMinutes / 60} hr(s).`
    );
  };

  const quickToggleStatus = async (slot: MealSlot, nextStatus: SlotStatus) => {
    await onRunAction(
      'upsert_slot',
      {
        id: slot.id,
        title: slot.title,
        titleBn: slot.titleBn,
        mealType: slot.mealType,
        status: nextStatus,
        cutoffIso: slot.cutoffIso,
        deliveryStartTime: slot.deliveryStartTime,
        deliveryEndTime: slot.deliveryEndTime,
        deliveryWindow: slot.deliveryWindow,
        maxCapacity: slot.maxCapacity,
      },
      `"${slot.title}" marked ${nextStatus}.`
    );
  };

  const openEditZone = (z: DeliveryZone) => {
    setZoneId(z.id);
    setZoneCode(z.code);
    setZoneName(z.name);
    setZoneNameBn(z.nameBn);
    setZoneFee(String(z.deliveryFee));
    setZoneFreeMin(String(z.freeDeliveryMinBoxes));
    setZoneActive(z.active);
    setZoneModalOpen(true);
  };

  const openNewZone = () => {
    setZoneId('');
    setZoneCode('');
    setZoneName('');
    setZoneNameBn('');
    setZoneFee('20');
    setZoneFreeMin('3');
    setZoneActive(true);
    setZoneModalOpen(true);
  };

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onRunAction(
      'upsert_zone',
      {
        id: zoneId || undefined,
        code: zoneCode.trim().toUpperCase(),
        name: zoneName.trim(),
        nameBn: zoneNameBn.trim() || zoneName.trim(),
        deliveryFee: Number(zoneFee) || 0,
        freeDeliveryMinBoxes: Number(zoneFreeMin) || 0,
        active: zoneActive,
      },
      lang === 'bn' ? 'ডেলিভারি জোন সেভ হয়েছে।' : 'Delivery zone saved.'
    );
    if (ok) setZoneModalOpen(false);
  };

  const openNewPromo = () => {
    setPromoId('');
    setPromoCode('');
    setPromoDescEn('');
    setPromoDescBn('');
    setPromoType('fixed');
    setPromoValue('30');
    setPromoMinOrder('150');
    setPromoMaxDiscount('');
    setPromoUsageLimit('');
    setPromoExpiresAt('');
    setPromoFirstOnly(false);
    setPromoActive(true);
    setPromoModalOpen(true);
  };

  const openEditPromo = (p: PromoCode) => {
    setPromoId(p.id);
    setPromoCode(p.code);
    setPromoDescEn(p.descriptionEn);
    setPromoDescBn(p.descriptionBn);
    setPromoType(p.discountType);
    setPromoValue(String(p.discountValue));
    setPromoMinOrder(String(p.minOrderAmount || 0));
    setPromoMaxDiscount(p.maxDiscount ? String(p.maxDiscount) : '');
    setPromoUsageLimit(p.usageLimit ? String(p.usageLimit) : '');
    setPromoExpiresAt(p.expiresAt ? p.expiresAt.slice(0, 10) : '');
    setPromoFirstOnly(Boolean(p.firstOrderOnly));
    setPromoActive(p.active);
    setPromoModalOpen(true);
  };

  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onRunAction(
      'upsert_promo',
      {
        id: promoId || undefined,
        code: promoCode.trim().toUpperCase(),
        descriptionEn: promoDescEn.trim(),
        descriptionBn: promoDescBn.trim(),
        discountType: promoType,
        discountValue: Number(promoValue) || 10,
        minOrderAmount: Number(promoMinOrder) || 0,
        maxDiscount: promoType === 'percent' && promoMaxDiscount ? Number(promoMaxDiscount) : null,
        usageLimit: promoUsageLimit ? Number(promoUsageLimit) : null,
        expiresAt: promoExpiresAt || '',
        firstOrderOnly: promoFirstOnly,
        active: promoActive,
      },
      lang === 'bn' ? 'প্রোমো কোড সেভ হয়েছে।' : `Promo code ${promoCode.trim().toUpperCase()} saved.`
    );
    if (ok) setPromoModalOpen(false);
  };

  const togglePromoActive = async (p: PromoCode) => {
    await onRunAction(
      'upsert_promo',
      { ...p, expiresAt: p.expiresAt ? p.expiresAt.slice(0, 10) : '', active: !p.active },
      `${p.code} ${!p.active ? 'activated' : 'paused'}.`
    );
  };

  const handleDeletePromo = async (p: PromoCode) => {
    await onRunAction(
      'delete_promo',
      { id: p.id },
      lang === 'bn' ? `প্রোমো ${p.code} ডিলিট হয়েছে।` : `Deleted promo ${p.code}.`
    );
  };

  return (
    <div className="space-y-7">
      {/* Section 1: Meal Slots, Cutoff Timing & Assigned Dish Checklist */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              {lang === 'bn' ? 'মিল স্লট, টাইমিং ও খাবার নিয়ন্ত্রণ' : 'Meal Slots, Timing & Dish Control'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'bn'
                ? 'দুপুর ও রাতের খাবারের সময় এবং কোন কোন খাবার ওই সময়ে অর্ডার করা যাবে তা সিলেক্ট করুন। সময় শেষ হলেই ওই স্লটের সব খাবার অটো-ডিঅ্যাকটিভ হয়ে যাবে।'
                : 'Set Lunch/Dinner cutoff times and check which dishes run under each slot. All dishes under a slot auto-deactivate once cutoff expires.'}
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={openNewSlot}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{lang === 'bn' ? 'নতুন স্লট' : 'Add Meal Slot'}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {slots.map((slot) => {
            const fillPct = Math.min(
              100,
              Math.round((slot.bookedPlates / Math.max(1, slot.maxCapacity)) * 100)
            );
            const remaining = Math.max(0, slot.maxCapacity - slot.bookedPlates);
            const cutoffDate = new Date(slot.cutoffIso);
            const isExpired = Number.isFinite(cutoffDate.getTime()) && cutoffDate.getTime() <= nowMs;
            const effectiveClosed = slot.status === 'closed' || (slot.status === 'open' && isExpired);
            const cutoffText = Number.isNaN(cutoffDate.getTime())
              ? slot.cutoffIso
              : cutoffDate.toLocaleString('en-GB', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                });

            const assignedDishes = menuItems.filter((m) => m.slotIds.includes(slot.id));

            return (
              <div
                key={slot.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">{slot.title}</h3>
                      <p className="text-xs text-slate-500 font-bn">{slot.titleBn}</p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 ${
                        !effectiveClosed && slot.status === 'open'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : slot.status === 'paused'
                            ? 'bg-amber-50 border-amber-200 text-amber-900'
                            : 'bg-red-50 border-red-200 text-red-800'
                      }`}
                    >
                      {!effectiveClosed && slot.status === 'open' ? (
                        <Unlock className="w-3 h-3" />
                      ) : (
                        <Lock className="w-3 h-3" />
                      )}
                      <span>
                        {effectiveClosed && (slot.closedByCutoff || isExpired)
                          ? lang === 'bn'
                            ? 'সময় শেষ (বন্ধ)'
                            : 'Cutoff Expired'
                          : slot.status.toUpperCase()}
                      </span>
                    </span>
                  </div>

                  {/* Cutoff Expired Lock Notice */}
                  {(slot.closedByCutoff || effectiveClosed) && (
                    <div className="p-3 rounded-xl bg-red-50/80 border border-red-200 text-xs text-red-900 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                      <span>
                        {lang === 'bn'
                          ? `অর্ডারের সময় শেষ হওয়ায় এই স্লটের ${assignedDishes.length}টি খাবার স্টোরফ্রন্টে বন্ধ রয়েছে। নতুন সময় দিয়ে চালু না করা পর্যন্ত অফ থাকবে।`
                          : `All ${assignedDishes.length} dishes under this slot are deactivated on the storefront until Admin re-opens with a new cutoff time.`}
                      </span>
                    </div>
                  )}

                  {/* Time Info Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                      <div className="text-[11px] text-slate-500">
                        {lang === 'bn' ? 'অর্ডার শেষ সময় (Cutoff)' : 'Order Cutoff Time'}
                      </div>
                      <div className="font-mono font-bold text-slate-900 mt-0.5 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span>{cutoffText}</span>
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                      <div className="text-[11px] text-slate-500">
                        {lang === 'bn' ? 'ডেলিভারি সময়' : 'Delivery Window'}
                      </div>
                      <div className="font-mono font-bold text-slate-900 mt-0.5">
                        {slot.deliveryWindow}
                      </div>
                    </div>
                  </div>

                  {/* Assigned Dishes Preview */}
                  <div className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700 inline-flex items-center gap-1.5">
                        <UtensilsCrossed className="w-3.5 h-3.5 text-amber-700" />
                        <span>
                          {lang === 'bn'
                            ? `এই সময়ে চালু খাবার (${assignedDishes.length}টি)`
                            : `Assigned Dishes (${assignedDishes.length})`}
                        </span>
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openEditSlot(slot)}
                          className="text-[11px] font-semibold text-amber-800 hover:underline cursor-pointer"
                        >
                          {lang === 'bn' ? 'খাবার সিলেক্ট করুন' : 'Select Dishes'}
                        </button>
                      )}
                    </div>

                    {assignedDishes.length === 0 ? (
                      <p className="text-[11px] text-slate-400 italic">
                        {lang === 'bn'
                          ? 'কোনো খাবার যুক্ত করা হয়নি।'
                          : 'No dishes assigned to this slot yet.'}
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {assignedDishes.slice(0, 6).map((d) => (
                          <span
                            key={d.id}
                            className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                              d.active
                                ? 'bg-white border-slate-200 text-slate-700'
                                : 'bg-slate-100 border-slate-200 text-slate-400 line-through'
                            } ${lang === 'bn' ? 'font-bn' : ''}`}
                          >
                            {lang === 'bn' ? d.nameBn : d.nameEn}
                          </span>
                        ))}
                        {assignedDishes.length > 6 && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] font-mono font-semibold text-amber-900">
                            +{assignedDishes.length - 6} more
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Capacity Progress Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-600 font-medium">
                        {lang === 'bn' ? 'বুকিং ক্যাপাসিটি' : 'Batch Capacity'}
                      </span>
                      <span className="font-mono tabular-nums font-bold text-slate-900">
                        {slot.bookedPlates} / {slot.maxCapacity} ({fillPct}% · {remaining} left)
                      </span>
                    </div>
                    {slot.autoResetDaily && slot.dailyCutoffTime && (
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                        <RefreshCw className="w-3 h-3" />
                        <span>
                          {lang === 'bn'
                            ? `দৈনিক অটো-রিসেট · কাটঅফ ${slot.dailyCutoffTime}`
                            : `Auto-resets daily · cutoff ${slot.dailyCutoffTime} BST`}
                        </span>
                      </div>
                    )}
                    <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          fillPct >= 90
                            ? 'bg-red-600'
                            : fillPct >= 70
                              ? 'bg-amber-600'
                              : 'bg-emerald-600'
                        }`}
                        style={{ width: `${fillPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Action Footer */}
                {canEdit && (
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openEditSlot(slot)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-amber-700" />
                      <span>
                        {lang === 'bn' ? 'সময় ও খাবার এডিট' : 'Edit Time & Dishes'}
                      </span>
                    </button>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {!effectiveClosed && slot.status === 'open' ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void quickToggleStatus(slot, 'paused')}
                            className="min-h-[36px] px-3 py-1 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold cursor-pointer"
                          >
                            Pause
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void quickToggleStatus(slot, 'closed')}
                            className="min-h-[36px] px-3 py-1 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-800 text-xs font-semibold cursor-pointer"
                          >
                            Close Now
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void quickReopenSlot(slot, 120)}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>{lang === 'bn' ? 'আবার চালু (+২ ঘণ্টা)' : 'Re-open (+2 hrs)'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: Delivery Zones */}
      <section className="space-y-4 pt-4 border-t border-slate-200">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">
              {lang === 'bn' ? 'ডেলিভারি এরিয়া ও চার্জ' : 'Delivery Zones & Fees'}
            </h2>
            <p className="text-xs text-slate-500">
              {lang === 'bn'
                ? 'এই তালিকাটি কাস্টমারদের /track (অর্ডার ট্র্যাক) পেজের ডেলিভারি এরিয়া সেকশনে দেখায়।'
                : 'Displayed on the public /track page under Delivery Areas & applied automatically at checkout.'}
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={openNewZone}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'নতুন এরিয়া' : 'Add Zone'}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {zones.map((z) => (
            <div
              key={z.id}
              className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 font-mono">
                    <MapPin className="w-3.5 h-3.5" />
                    Zone {z.code}
                  </span>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                      z.active ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {z.active ? 'Active' : 'Off'}
                  </span>
                </div>
                <div className="text-sm font-bold text-slate-900">{z.name}</div>
                <div className="text-xs text-slate-500 font-bn">{z.nameBn}</div>
              </div>

              <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                <div className="font-mono tabular-nums">
                  <div className="font-bold text-slate-900">{formatTaka(z.deliveryFee)}</div>
                  <div className="text-[10px] text-slate-500">
                    Free on {z.freeDeliveryMinBoxes}+ packs
                  </div>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => openEditZone(z)}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Edit
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 3: Promo Codes & Repeat-Order Discounts */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 tracking-tight inline-flex items-center gap-2">
              <Tag className="w-4 h-4 text-amber-700" />
              <span>{lang === 'bn' ? 'প্রোমো কোড ও ডিসকাউন্ট' : 'Promo Codes & Discounts'}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'bn'
                ? 'রিপিট অর্ডার বাড়াতে ফিক্সড বা পারসেন্টেজ ডিসকাউন্ট কোড তৈরি ও নিয়ন্ত্রণ করুন।'
                : 'Create fixed ৳ or percentage discount codes with minimum order, expiry, and usage limits.'}
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={openNewPromo}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'নতুন প্রোমো' : 'Add Promo'}</span>
            </button>
          )}
        </div>

        {promoCodes.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center text-xs text-slate-500">
            {lang === 'bn'
              ? 'এখনও কোনো প্রোমো কোড তৈরি করা হয়নি। কাস্টমারদের ছাড় দিতে "নতুন প্রোমো" বাটনে ক্লিক করুন।'
              : 'No promo codes yet. Click "Add Promo" to offer discounts at checkout.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {promoCodes.map((p) => {
              const expired = p.expiresAt ? new Date(p.expiresAt).getTime() < nowMs : false;
              const maxed = p.usageLimit ? p.usedCount >= p.usageLimit : false;
              const isLive = p.active && !expired && !maxed;
              return (
                <div
                  key={p.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-lg tracking-wider">
                        {p.code}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                          isLive
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {expired ? 'Expired' : maxed ? 'Limit Hit' : p.active ? 'Live' : 'Paused'}
                      </span>
                    </div>
                    <div className="text-base font-bold font-mono text-amber-800">
                      {p.discountType === 'percent'
                        ? `${p.discountValue}% OFF${p.maxDiscount ? ` (max ${formatTaka(p.maxDiscount)})` : ''}`
                        : `${formatTaka(p.discountValue)} OFF`}
                    </div>
                    <p className={`text-xs text-slate-600 ${lang === 'bn' ? 'font-bn' : ''}`}>
                      {lang === 'bn' ? p.descriptionBn : p.descriptionEn}
                    </p>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono text-slate-500">
                      <span>Min: {formatTaka(p.minOrderAmount || 0)}</span>
                      <span>
                        Used: {p.usedCount}
                        {p.usageLimit ? `/${p.usageLimit}` : ''}
                      </span>
                      {p.firstOrderOnly && <span className="text-indigo-700 font-semibold">1st Order</span>}
                      {p.expiresAt && <span>Exp: {p.expiresAt.slice(0, 10)}</span>}
                    </div>
                  </div>

                  {canEdit && (
                    <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void togglePromoActive(p)}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                      >
                        {p.active ? 'Pause' : 'Activate'}
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditPromo(p)}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeletePromo(p)}
                          aria-label={`Delete ${p.code}`}
                          className="min-h-[34px] w-8 rounded-lg border border-red-200 hover:bg-red-50 text-red-700 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Edit / Add Meal Slot Popup Modal (with Integrated Dish Checklist) */}
      {slotModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={() => setSlotModalOpen(false)}
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
          />
          <form
            onSubmit={handleSaveSlot}
            className="relative z-10 w-full sm:max-w-xl max-h-[92vh] bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h2 className="text-base font-bold text-slate-900">
                {slotId
                  ? lang === 'bn'
                    ? 'মিল স্লট, টাইম ও খাবার সেট করুন'
                    : 'Configure Meal Slot, Cutoff & Dishes'
                  : lang === 'bn'
                    ? 'নতুন মিল স্লট তৈরি করুন'
                    : 'Create Meal Slot'}
              </h2>
              <button
                type="button"
                onClick={() => setSlotModalOpen(false)}
                className="w-9 h-9 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Slot Title (EN) *
                  </label>
                  <input
                    type="text"
                    required
                    value={slotTitle}
                    onChange={(e) => setSlotTitle(e.target.value)}
                    placeholder="Today's Lunch"
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    স্লটের নাম (বাংলা)
                  </label>
                  <input
                    type="text"
                    value={slotTitleBn}
                    onChange={(e) => setSlotTitleBn(e.target.value)}
                    placeholder="দুপুরের খাবার"
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-bn border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Meal Type</label>
                  <select
                    value={slotMealType}
                    onChange={(e) => setSlotMealType(e.target.value as MealType)}
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="breakfast">Breakfast</option>
                    <option value="lunch">Lunch</option>
                    <option value="snacks">Snacks</option>
                    <option value="dinner">Dinner</option>
                    <option value="sehri">Sehri</option>
                    <option value="feast">Feast</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={slotStatus}
                    onChange={(e) => setSlotStatus(e.target.value as SlotStatus)}
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="open">Open (Accepting Orders)</option>
                    <option value="paused">Paused</option>
                    <option value="closed">Closed (Locked)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Max Capacity
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={slotMaxCap}
                    onChange={(e) => setSlotMaxCap(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {/* Exact Cutoff Date & Time Control */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <label className="block text-xs font-bold text-slate-800">
                  {lang === 'bn'
                    ? 'অর্ডার বন্ধের তারিখ ও সময় (Cutoff)'
                    : 'Order Cutoff Date & Time'}
                </label>
                <input
                  type="datetime-local"
                  required
                  value={slotCutoffLocal}
                  onChange={(e) => setSlotCutoffLocal(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl bg-white"
                />
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: '+1 hr', mins: 60 },
                    { label: '+2 hrs', mins: 120 },
                    { label: '+4 hrs', mins: 240 },
                    { label: '+12 hrs', mins: 720 },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setSlotCutoffLocal(makeOffsetLocalDatetime(p.mins))}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-mono font-semibold text-slate-700 cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500">
                  {lang === 'bn'
                    ? 'এই সময় পার হলেই নিচের সিলেক্ট করা সব খাবারের অর্ডার অটো-ডিঅ্যাকটিভ হয়ে যাবে।'
                    : 'All checked dishes below will automatically deactivate once this cutoff time passes.'}
                </p>
              </div>

              {/* Delivery Start & End Time Pickers */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Delivery Start Time
                  </label>
                  <input
                    type="time"
                    value={slotDeliveryStart}
                    onChange={(e) => setSlotDeliveryStart(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Delivery End Time
                  </label>
                  <input
                    type="time"
                    value={slotDeliveryEnd}
                    onChange={(e) => setSlotDeliveryEnd(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {/* Daily Auto-Reset Schedule */}
              <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200/80 space-y-2.5">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={slotAutoResetDaily}
                    onChange={(e) => setSlotAutoResetDaily(e.target.checked)}
                    className="w-4 h-4 accent-emerald-700"
                  />
                  <span className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5 text-emerald-700" />
                    {lang === 'bn'
                      ? 'প্রতিদিন নির্দিষ্ট সময়ে অটো-ওপেন ও রিসেট করুন'
                      : 'Auto-open & reset this batch daily on schedule'}
                  </span>
                </label>
                {slotAutoResetDaily && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center pt-1">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        {lang === 'bn' ? 'দৈনিক কাটঅফ সময় (BST)' : 'Daily Cutoff Time (Asia/Dhaka)'}
                      </label>
                      <input
                        type="time"
                        value={slotDailyCutoffTime}
                        onChange={(e) => setSlotDailyCutoffTime(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-1.5 text-base sm:text-sm font-mono border border-emerald-200 rounded-xl bg-white"
                      />
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      {lang === 'bn'
                        ? 'নতুন দিনে ক্যাপাসিটি ও বক্স টোকেন অটো-রিসেট হয়ে স্লট চালু হয়ে যাবে।'
                        : 'On each new Dhaka calendar day before cutoff, capacity & tokens reset and the slot opens automatically.'}
                    </p>
                  </div>
                )}
              </div>

              {/* Integrated Dish Checklist for this Meal Slot */}
              <div className="p-3.5 rounded-xl bg-amber-50/40 border border-amber-200/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
                      <UtensilsCrossed className="w-3.5 h-3.5 text-amber-700" />
                      <span>
                        {lang === 'bn'
                          ? 'এই স্লটের আন্ডারে কোন কোন খাবার থাকবে?'
                          : 'Dishes Running Under This Slot'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {selectedDishIds.length} / {menuItems.length}{' '}
                      {lang === 'bn' ? 'টি খাবার নির্বাচিত' : 'dishes selected'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedDishIds(menuItems.map((m) => m.id))}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                    >
                      {lang === 'bn' ? 'সবগুলো' : 'Select All'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedDishIds([])}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-600 cursor-pointer"
                    >
                      {lang === 'bn' ? 'সব বাদ' : 'Clear'}
                    </button>
                  </div>
                </div>

                {/* Dish Search */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={dishSearch}
                    onChange={(e) => setDishSearch(e.target.value)}
                    placeholder={
                      lang === 'bn' ? 'খাবারের নাম খুঁজুন…' : 'Filter dishes by name…'
                    }
                    className="w-full min-h-[38px] pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                  />
                </div>

                {/* Checklist Rows */}
                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                  {filteredModalDishes.map((dish) => {
                    const checked = selectedDishIds.includes(dish.id);
                    return (
                      <button
                        key={dish.id}
                        type="button"
                        onClick={() => toggleDish(dish.id)}
                        className={`w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                          checked
                            ? 'bg-white border-amber-500 ring-1 ring-amber-500/20'
                            : 'bg-white/60 border-slate-200 hover:bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {checked ? (
                            <CheckSquare className="w-4 h-4 text-amber-700 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {dish.nameEn}
                              {!dish.active && (
                                <span className="ml-1.5 text-[10px] font-semibold text-slate-400">
                                  (Hidden)
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 font-bn truncate">
                              {dish.nameBn}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-mono font-bold text-slate-800 shrink-0">
                          {formatTaka(dish.baseUnitPrice)}
                        </span>
                      </button>
                    );
                  })}
                  {filteredModalDishes.length === 0 && (
                    <div className="py-4 text-center text-xs text-slate-400">
                      No matching dishes.
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSlotModalOpen(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{busy ? 'Saving…' : 'Save Slot & Dishes'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Zone Modal */}
      {zoneModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={() => setZoneModalOpen(false)}
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
          />
          <form
            onSubmit={handleSaveZone}
            className="relative z-10 w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {zoneId ? 'Edit Delivery Zone' : 'Add Delivery Zone'}
              </h3>
              <button
                type="button"
                onClick={() => setZoneModalOpen(false)}
                className="w-9 h-9 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Code *</label>
                  <input
                    type="text"
                    required
                    maxLength={4}
                    value={zoneCode}
                    onChange={(e) => setZoneCode(e.target.value.toUpperCase())}
                    placeholder="H"
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm font-mono uppercase border border-slate-200 rounded-xl"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Name (EN) *
                  </label>
                  <input
                    type="text"
                    required
                    value={zoneName}
                    onChange={(e) => setZoneName(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  নাম (বাংলা)
                </label>
                <input
                  type="text"
                  value={zoneNameBn}
                  onChange={(e) => setZoneNameBn(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm font-bn border border-slate-200 rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Fee (৳)</label>
                  <input
                    type="number"
                    min={0}
                    value={zoneFee}
                    onChange={(e) => setZoneFee(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Free Min Packs
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={zoneFreeMin}
                    onChange={(e) => setZoneFreeMin(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
              <label className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={zoneActive}
                  onChange={(e) => setZoneActive(e.target.checked)}
                  className="w-4 h-4 accent-emerald-700"
                />
                <span>Active on Storefront</span>
              </label>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setZoneModalOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer"
              >
                Save Zone
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Promo Code Modal */}
      {promoModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={() => setPromoModalOpen(false)}
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
          />
          <form
            onSubmit={handleSavePromo}
            className="relative z-10 w-full sm:max-w-lg max-h-[92vh] bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold text-slate-900">
                {promoId
                  ? lang === 'bn'
                    ? 'প্রোমো কোড এডিট করুন'
                    : 'Edit Promo Code'
                  : lang === 'bn'
                    ? 'নতুন প্রোমো কোড'
                    : 'New Promo Code'}
              </h3>
              <button
                type="button"
                onClick={() => setPromoModalOpen(false)}
                className="w-9 h-9 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Code *</label>
                  <input
                    type="text"
                    required
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                    placeholder="KU30"
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm font-mono uppercase border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Type</label>
                  <select
                    value={promoType}
                    onChange={(e) => setPromoType(e.target.value as PromoDiscountType)}
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="fixed">Fixed Taka (৳)</option>
                    <option value="percent">Percent (%)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {promoType === 'percent' ? 'Discount (%)' : 'Discount (৳)'} *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={promoType === 'percent' ? 90 : 5000}
                    value={promoValue}
                    onChange={(e) => setPromoValue(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Min Order (৳)</label>
                  <input
                    type="number"
                    min={0}
                    value={promoMinOrder}
                    onChange={(e) => setPromoMinOrder(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
                {promoType === 'percent' && (
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Max Cap (৳)</label>
                    <input
                      type="number"
                      min={1}
                      placeholder="Optional"
                      value={promoMaxDiscount}
                      onChange={(e) => setPromoMaxDiscount(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                    />
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Description (EN)</label>
                  <input
                    type="text"
                    value={promoDescEn}
                    onChange={(e) => setPromoDescEn(e.target.value)}
                    placeholder="৳30 off lunch boxes"
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Description (BN)</label>
                  <input
                    type="text"
                    value={promoDescBn}
                    onChange={(e) => setPromoDescBn(e.target.value)}
                    placeholder="লাঞ্চ অর্ডারে ৩০ টাকা ছাড়"
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm font-bn border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Max Uses</label>
                  <input
                    type="number"
                    min={1}
                    placeholder="Unlimited"
                    value={promoUsageLimit}
                    onChange={(e) => setPromoUsageLimit(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Expiry Date</label>
                  <input
                    type="date"
                    value={promoExpiresAt}
                    onChange={(e) => setPromoExpiresAt(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <label className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={promoFirstOnly}
                    onChange={(e) => setPromoFirstOnly(e.target.checked)}
                    className="w-4 h-4 accent-indigo-700"
                  />
                  <span>First-order only</span>
                </label>
                <label className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={promoActive}
                    onChange={(e) => setPromoActive(e.target.checked)}
                    className="w-4 h-4 accent-emerald-700"
                  />
                  <span>Active at checkout</span>
                </label>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPromoModalOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer"
              >
                Save Promo
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
