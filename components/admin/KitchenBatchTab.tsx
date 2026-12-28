'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CheckSquare,
  ChefHat,
  Package,
  Plus,
  Printer,
  Save,
  Settings2,
  ShoppingBasket,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { getLocalDateStr } from '@/lib/admin-i18n';
import { formatHalfStep, getUnitSingularName } from '@/lib/numerals';
import type { KitchenIngredientRule, KitchenIngredientUnit } from '@/lib/types';
import type { AdminActionRunner, AdminLang, AdminStatePayload } from './types';

interface KitchenBatchTabProps {
  state: AdminStatePayload;
  canManage: boolean;
  busy: boolean;
  lang: AdminLang;
  onRunAction: AdminActionRunner;
}

function formatIngredientAmount(amount: number, unit: KitchenIngredientUnit): string {
  if (unit === 'g' && amount >= 1000) {
    return `${(amount / 1000).toFixed(2)} kg`;
  }
  if (unit === 'ml' && amount >= 1000) {
    return `${(amount / 1000).toFixed(2)} L`;
  }
  if (unit === 'pcs') {
    return `${Math.ceil(amount)} pcs`;
  }
  return `${Math.round(amount * 10) / 10} ${unit}`;
}

export default function KitchenBatchTab({
  state,
  canManage,
  busy,
  lang,
  onRunAction,
}: KitchenBatchTabProps) {
  const [slotFilter, setSlotFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('today');
  const [includePending, setIncludePending] = useState<boolean>(true);
  const [showFormulaModal, setShowFormulaModal] = useState<boolean>(false);

  // Draft state for Admin Formula Editor Modal
  const [bufferDraft, setBufferDraft] = useState<number>(state.kitchenFormulas.bufferPercent ?? 5);
  const [formulasDraft, setFormulasDraft] = useState<Record<string, KitchenIngredientRule[]>>(() =>
    structuredClone(state.kitchenFormulas.byDish || {})
  );
  const [selectedFormulaDishId, setSelectedFormulaDishId] = useState<string>(
    state.menuItems[0]?.id || ''
  );

  const openFormulaEditor = () => {
    setBufferDraft(state.kitchenFormulas.bufferPercent ?? 5);
    setFormulasDraft(structuredClone(state.kitchenFormulas.byDish || {}));
    setSelectedFormulaDishId(state.menuItems[0]?.id || '');
    setShowFormulaModal(true);
  };

  const todayStr = getLocalDateStr(0);

  // Active orders matching slot, date, and status filter
  const batchOrders = useMemo(() => {
    const allowedStatuses = includePending
      ? ['pending', 'approved', 'packed', 'out_for_delivery']
      : ['approved', 'packed'];
    return state.orders.filter((o) => {
      if (!allowedStatuses.includes(o.orderStatus)) return false;
      if (slotFilter !== 'all' && o.slotId !== slotFilter) return false;
      if (dateFilter === 'today' && getLocalDateStr(o.placedAt) !== todayStr) return false;
      return true;
    });
  }, [state.orders, slotFilter, dateFilter, includePending, todayStr]);

  // 1. Exact dish-by-dish cooking totals (respecting 0.5-step quantities!)
  const dishTotals = useMemo(() => {
    const map = new Map<
      string,
      {
        menuItemId: string;
        nameEn: string;
        nameBn: string;
        unitType: 'piece' | 'plate' | 'bowl' | 'box';
        totalUnits: number;
        totalPacks: number;
        portionBreakdown: Record<string, number>;
      }
    >();

    for (const ord of batchOrders) {
      for (const item of ord.items) {
        const key = item.menuItemId;
        const existing = map.get(key) || {
          menuItemId: key,
          nameEn: item.menuItemNameEn,
          nameBn: item.menuItemNameBn,
          unitType: item.unitType,
          totalUnits: 0,
          totalPacks: 0,
          portionBreakdown: {},
        };
        const unitsForLine = item.pieces * item.quantity;
        existing.totalUnits = Math.round((existing.totalUnits + unitsForLine) * 100) / 100;
        existing.totalPacks += item.quantity;
        const pKey = formatHalfStep(item.pieces);
        existing.portionBreakdown[pKey] = (existing.portionBreakdown[pKey] || 0) + item.quantity;
        map.set(key, existing);
      }
    }

    return Array.from(map.values()).sort((a, b) => b.totalUnits - a.totalUnits);
  }, [batchOrders]);

  // 2. Auto-calculated Raw Bazaar / Ingredient Shopping List from Admin's Formulas + Buffer %
  const bazaarTotals = useMemo(() => {
    const bufferMult = 1 + (state.kitchenFormulas.bufferPercent || 0) / 100;
    const agg = new Map<
      string,
      {
        nameEn: string;
        nameBn: string;
        unit: KitchenIngredientUnit;
        baseTotal: number;
        withBuffer: number;
      }
    >();

    for (const dish of dishTotals) {
      const rules = state.kitchenFormulas.byDish?.[dish.menuItemId] || [];
      for (const rule of rules) {
        // Normalize kg -> g and L -> ml for clean summing
        let normalizedUnit: KitchenIngredientUnit = rule.unit;
        let normalizedAmt = rule.amountPerUnit * dish.totalUnits;
        if (rule.unit === 'kg') {
          normalizedUnit = 'g';
          normalizedAmt *= 1000;
        } else if (rule.unit === 'L') {
          normalizedUnit = 'ml';
          normalizedAmt *= 1000;
        }

        const key = `${rule.nameEn.trim().toLowerCase()}__${normalizedUnit}`;
        const prev = agg.get(key) || {
          nameEn: rule.nameEn,
          nameBn: rule.nameBn || rule.nameEn,
          unit: normalizedUnit,
          baseTotal: 0,
          withBuffer: 0,
        };
        prev.baseTotal += normalizedAmt;
        prev.withBuffer = prev.baseTotal * bufferMult;
        agg.set(key, prev);
      }
    }

    return Array.from(agg.values()).sort((a, b) => b.withBuffer - a.withBuffer);
  }, [dishTotals, state.kitchenFormulas]);

  const totalBoxes = batchOrders.reduce((s, o) => s + o.totalBoxes, 0);

  // Formula editor helpers
  const activeDishRules = formulasDraft[selectedFormulaDishId] || [];

  const updateRule = (idx: number, patch: Partial<KitchenIngredientRule>) => {
    setFormulasDraft((prev) => {
      const list = [...(prev[selectedFormulaDishId] || [])];
      list[idx] = { ...list[idx], ...patch };
      return { ...prev, [selectedFormulaDishId]: list };
    });
  };

  const addRule = () => {
    setFormulasDraft((prev) => {
      const list = [...(prev[selectedFormulaDishId] || [])];
      list.push({
        id: `ing-${Date.now()}-${list.length}`,
        nameEn: '',
        nameBn: '',
        amountPerUnit: 50,
        unit: 'g',
      });
      return { ...prev, [selectedFormulaDishId]: list };
    });
  };

  const removeRule = (idx: number) => {
    setFormulasDraft((prev) => {
      const list = [...(prev[selectedFormulaDishId] || [])];
      list.splice(idx, 1);
      return { ...prev, [selectedFormulaDishId]: list };
    });
  };

  const saveFormulas = async () => {
    const ok = await onRunAction(
      'update_kitchen_formulas',
      {
        bufferPercent: bufferDraft,
        byDish: formulasDraft,
      },
      lang === 'bn'
        ? 'কিচেন কুকিং ফর্মুলা সংরক্ষিত হয়েছে।'
        : 'Kitchen cooking formulas saved.'
    );
    if (ok) setShowFormulaModal(false);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            {lang === 'bn' ? 'কিচেন ব্যাচ প্রোডাকশন শিট' : 'Kitchen Batch Production Sheet'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {lang === 'bn'
              ? 'অ্যাডমিনের সেট করা রেশিও ও বাফার অনুযায়ী রান্না এবং কাঁচাবাজারের নির্ভুল হিসাব।'
              : 'Exact 0.5-step cooking totals & raw bazaar weights driven by your admin-configured ratios.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {canManage && (
            <button
              type="button"
              onClick={openFormulaEditor}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'হিসাব ফর্মুলা সেট করুন' : 'Configure Cooking Formulas'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{lang === 'bn' ? 'প্রিন্ট শিট' : 'Print Sheet'}</span>
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={slotFilter}
            onChange={(e) => setSlotFilter(e.target.value)}
            aria-label="Filter by meal slot"
            className="min-h-[40px] px-3 py-1.5 text-base sm:text-xs border border-slate-200 rounded-xl bg-white"
          >
            <option value="all">{lang === 'bn' ? 'সব মিল স্লট' : 'All Meal Slots'}</option>
            {state.slots.map((s) => (
              <option key={s.id} value={s.id}>
                {lang === 'bn' ? s.titleBn : s.title}
              </option>
            ))}
          </select>

          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter by date"
            className="min-h-[40px] px-3 py-1.5 text-base sm:text-xs border border-slate-200 rounded-xl bg-white"
          >
            <option value="all">{lang === 'bn' ? 'সব অ্যাক্টিভ অর্ডার' : 'All Active Orders'}</option>
            <option value="today">{lang === 'bn' ? 'শুধু আজকের অর্ডার' : "Today's Orders Only"}</option>
          </select>

          <label className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={includePending}
              onChange={(e) => setIncludePending(e.target.checked)}
              className="w-4 h-4 accent-amber-700"
            />
            <span>{lang === 'bn' ? 'পেন্ডিং অর্ডারসহ' : 'Include Pending Orders'}</span>
          </label>
        </div>

        <div className="text-xs text-slate-600 font-mono tabular-nums">
          {batchOrders.length} orders · {totalBoxes} packs · +{state.kitchenFormulas.bufferPercent}% buffer
        </div>
      </div>

      {/* Top Two-Column Grid: Dish Cooking Totals + Raw Bazaar Shopping List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Dish Cooking Totals */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
              <ChefHat className="w-4 h-4 text-amber-700" />
              <span>{lang === 'bn' ? 'ডিশ অনুযায়ী মোট রান্নার পরিমাণ' : 'Dish Cooking Totals'}</span>
            </h2>
            <span className="text-xs font-mono text-slate-500">{dishTotals.length} items</span>
          </div>

          {dishTotals.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              {lang === 'bn' ? 'এই ফিল্টারে কোনো অ্যাক্টিভ অর্ডার নেই।' : 'No active orders in this batch.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {dishTotals.map((d) => {
                const unitLabel = getUnitSingularName(d.unitType);
                const breakdownStr = Object.entries(d.portionBreakdown)
                  .map(([p, count]) => `${p} ${unitLabel.en.toLowerCase()} × ${count}`)
                  .join(' · ');
                return (
                  <div
                    key={d.menuItemId}
                    className="px-5 py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900">
                        {lang === 'bn' ? d.nameBn : d.nameEn}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {breakdownStr} ({d.totalPacks} packs)
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-base font-bold font-mono tabular-nums text-amber-900">
                        {formatHalfStep(d.totalUnits)}{' '}
                        <span className="text-xs font-medium text-slate-600">
                          {lang === 'bn' ? unitLabel.bn : `${unitLabel.en.toLowerCase()}s`}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Raw Bazaar / Shopping List */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
              <ShoppingBasket className="w-4 h-4 text-emerald-700" />
              <span>
                {lang === 'bn' ? 'কাঁচাবাজার ও উপকরণ হিসাব' : 'Raw Bazaar & Ingredients'}
              </span>
            </h2>
            <span className="text-[11px] font-mono text-emerald-800 font-semibold">
              +{state.kitchenFormulas.bufferPercent}% buffer
            </span>
          </div>

          {bazaarTotals.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              {lang === 'bn'
                ? 'উপকরণের ফর্মুলা সেট করা নেই অথবা অর্ডার খালি।'
                : 'No ingredient formulas matched active orders. Click "Configure Cooking Formulas" to set ratios.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {bazaarTotals.map((ing, idx) => (
                <div
                  key={idx}
                  className="px-5 py-3 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      {lang === 'bn' ? ing.nameBn : ing.nameEn}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      Base: {formatIngredientAmount(ing.baseTotal, ing.unit)}
                    </div>
                  </div>
                  <div className="text-sm font-bold font-mono tabular-nums text-emerald-900">
                    {formatIngredientAmount(ing.withBuffer, ing.unit)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Box-by-Box Packing Sheet */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
            <Package className="w-4 h-4 text-slate-700" />
            <span>{lang === 'bn' ? 'বক্স প্যাকিং চেকলিস্ট' : 'Box-by-Box Packing Checklist'}</span>
          </h2>
          <span className="text-xs font-mono text-slate-500">{batchOrders.length} tickets</span>
        </div>

        {batchOrders.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">No packing tickets.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {batchOrders.map((ord) => {
              const packedSet = new Set(ord.packedItemIndices || []);
              const allPacked =
                ord.items.length > 0 && ord.items.every((_, idx) => packedSet.has(idx));
              const isApproved = ord.orderStatus === 'approved';
              const isAlreadyPacked = ['packed', 'out_for_delivery', 'delivered'].includes(
                ord.orderStatus
              );

              return (
                <div
                  key={ord.id}
                  className="px-5 py-4 space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-sm text-slate-900">
                        {ord.boxToken}
                      </span>
                      <span className="text-xs font-semibold text-slate-700">
                        {ord.customerName}
                      </span>
                      <span className="text-[11px] text-slate-400">Zone {ord.zoneCode}</span>
                      <span className="text-[11px] font-mono text-slate-500 uppercase">
                        [{ord.orderStatus}]
                      </span>
                    </div>

                    {isApproved && (
                      <div className="flex items-center gap-2 print:hidden">
                        <span
                          className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-md ${
                            allPacked
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {ord.items.filter((_, idx) => packedSet.has(idx)).length}/{ord.items.length}
                        </span>
                        <button
                          type="button"
                          disabled={busy || !allPacked}
                          onClick={() =>
                            onRunAction(
                              'update_order',
                              { orderId: ord.id, orderStatus: 'packed' },
                              `Marked ${ord.boxToken} packed.`
                            )
                          }
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {lang === 'bn' ? 'প্যাকড সম্পন্ন' : 'Mark Packed'}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Per-item interactive packing checkboxes */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {ord.items.map((it, idx) => {
                      const checked = packedSet.has(idx) || isAlreadyPacked;
                      if (isApproved) {
                        return (
                          <button
                            key={idx}
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              onRunAction('toggle_pack_item', {
                                orderId: ord.id,
                                itemIndex: idx,
                              })
                            }
                            className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-left text-xs flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-50 ${
                              checked
                                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                                : 'bg-slate-50 border-slate-200 hover:border-amber-400 text-slate-800'
                            }`}
                          >
                            {checked ? (
                              <CheckSquare className="w-4 h-4 text-emerald-700 shrink-0" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-400 shrink-0" />
                            )}
                            <span className={checked ? 'line-through opacity-80' : 'font-medium'}>
                              {it.menuItemNameEn} ({it.pieceLabelEn}) ×{it.quantity}
                            </span>
                          </button>
                        );
                      }
                      return (
                        <div
                          key={idx}
                          className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-700 flex items-center gap-1.5"
                        >
                          {isAlreadyPacked && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          )}
                          <span>
                            {it.menuItemNameEn} ({it.pieceLabelEn}) ×{it.quantity}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {ord.kitchenNote && (
                    <div className="text-[11px] font-semibold text-amber-800">
                      Chef Note: {ord.kitchenNote}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Admin Cooking Formula Configuration Modal */}
      {showFormulaModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={() => setShowFormulaModal(false)}
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
          />
          <div className="relative z-10 w-full sm:max-w-2xl max-h-[92vh] bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {lang === 'bn' ? 'কিচেন কুকিং ফর্মুলা এডিটর' : 'Kitchen Cooking Formula Editor'}
                </h2>
                <p className="text-xs text-slate-500">
                  {lang === 'bn'
                    ? 'প্রতি ১.০ ইউনিট খাবারের জন্য কাঁচা উপকরণের পরিমাণ সেট করুন।'
                    : 'Set raw ingredient weight per 1.0 unit of each dish. Bazaar totals recalculate automatically.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowFormulaModal(false)}
                className="w-9 h-9 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Buffer % + Dish Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'bn' ? 'ডিশ নির্বাচন করুন' : 'Select Dish'}
                  </label>
                  <select
                    value={selectedFormulaDishId}
                    onChange={(e) => setSelectedFormulaDishId(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    {state.menuItems.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nameEn} (per 1 {m.unitType})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'bn' ? 'অতিরিক্ত সেফটি বাফার (%)' : 'Extra Safety Buffer (%)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={bufferDraft}
                    onChange={(e) => setBufferDraft(Math.min(50, Math.max(0, Number(e.target.value) || 0)))}
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl bg-white"
                  />
                </div>
              </div>

              {/* Ingredient Rules for Selected Dish */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">
                    {lang === 'bn' ? 'প্রতি ১ ইউনিটে উপকরণ' : 'Raw Ingredients per 1.0 Unit'}
                  </span>
                  <button
                    type="button"
                    onClick={addRule}
                    className="min-h-[36px] px-3 py-1 rounded-lg bg-amber-50 border border-amber-200 hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'উপকরণ যোগ করুন' : 'Add Ingredient'}</span>
                  </button>
                </div>

                {activeDishRules.length === 0 ? (
                  <div className="p-5 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
                    No raw ingredients configured for this dish yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {activeDishRules.map((rule, idx) => (
                      <div
                        key={rule.id}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                      >
                        <input
                          type="text"
                          placeholder="Name (EN)"
                          value={rule.nameEn}
                          onChange={(e) => updateRule(idx, { nameEn: e.target.value })}
                          className="sm:col-span-4 min-h-[40px] px-2.5 py-1.5 text-base sm:text-xs border border-slate-200 rounded-lg bg-white"
                        />
                        <input
                          type="text"
                          placeholder="নাম (বাংলা)"
                          value={rule.nameBn}
                          onChange={(e) => updateRule(idx, { nameBn: e.target.value })}
                          className="sm:col-span-3 min-h-[40px] px-2.5 py-1.5 text-base sm:text-xs font-bn border border-slate-200 rounded-lg bg-white"
                        />
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={rule.amountPerUnit}
                          onChange={(e) =>
                            updateRule(idx, { amountPerUnit: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="sm:col-span-2 min-h-[40px] px-2.5 py-1.5 text-base sm:text-xs font-mono border border-slate-200 rounded-lg bg-white"
                        />
                        <select
                          value={rule.unit}
                          onChange={(e) =>
                            updateRule(idx, { unit: e.target.value as KitchenIngredientUnit })
                          }
                          className="sm:col-span-2 min-h-[40px] px-2 py-1.5 text-base sm:text-xs border border-slate-200 rounded-lg bg-white"
                        >
                          <option value="g">g</option>
                          <option value="kg">kg</option>
                          <option value="ml">ml</option>
                          <option value="L">L</option>
                          <option value="pcs">pcs</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => removeRule(idx)}
                          aria-label="Remove ingredient"
                          className="sm:col-span-1 h-9 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowFormulaModal(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                {lang === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void saveFormulas()}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{busy ? 'Saving…' : lang === 'bn' ? 'ফর্মুলা সেভ করুন' : 'Save Formulas'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
