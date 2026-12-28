'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  MapPin,
  Phone,
  RotateCcw,
  Save,
  ShieldAlert,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import { ADMIN_COPY, getRiskStyle, getStatusStyle } from '@/lib/admin-i18n';
import { formatTaka } from '@/lib/numerals';
import type {
  CustomerProfile,
  DeliveryZone,
  OrderRecord,
  RiskLevel,
} from '@/lib/types';
import CopyableText from '@/components/ui/CopyableText';
import type { AdminActionRunner, AdminLang } from './types';

interface CustomerProfileModalProps {
  customer: CustomerProfile | null;
  orders: OrderRecord[];
  zones: DeliveryZone[];
  canManage: boolean;
  busy: boolean;
  lang: AdminLang;
  onClose: () => void;
  onRunAction: AdminActionRunner;
}

export default function CustomerProfileModal({
  customer,
  orders,
  zones,
  canManage,
  busy,
  lang,
  onClose,
  onRunAction,
}: CustomerProfileModalProps) {
  const t = ADMIN_COPY[lang];

  const [name, setName] = useState(customer?.name || '');
  const [zoneCode, setZoneCode] = useState(customer?.zoneCode || zones[0]?.code || 'H');
  const [messAddress, setMessAddress] = useState(customer?.messAddress || '');
  const [floorRoom, setFloorRoom] = useState(customer?.floorRoom || '');
  const [savedDeliveryNote, setSavedDeliveryNote] = useState(customer?.savedDeliveryNote || '');
  const [riskLevel, setRiskLevel] = useState<RiskLevel>(customer?.riskLevel || 'new');
  const [forceAdvance, setForceAdvance] = useState<boolean>(Boolean(customer?.forceAdvance));
  const [adminNotes, setAdminNotes] = useState(customer?.adminNotes || '');

  const customerPhone = customer?.phone || '';

  useEffect(() => {
    if (!customer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [customer, onClose]);

  const customerOrders = useMemo(() => {
    if (!customerPhone) return [];
    return orders
      .filter((o) => o.customerPhone === customerPhone)
      .sort((a, b) => new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime());
  }, [orders, customerPhone]);

  if (!customer) return null;

  const riskStyle = getRiskStyle(riskLevel);
  const zoneName =
    zones.find((z) => z.code === zoneCode)?.name || zoneCode;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onRunAction(
      'update_customer',
      {
        phone: customer.phone,
        name: name.trim() || customer.name,
        zoneCode,
        messAddress: messAddress.trim(),
        floorRoom: floorRoom.trim(),
        savedDeliveryNote: savedDeliveryNote.trim(),
        riskLevel,
        forceAdvance,
        adminNotes: adminNotes.trim(),
      },
      lang === 'bn'
        ? `${customer.name}-এর প্রোফাইল আপডেট হয়েছে।`
        : `Updated profile for ${name.trim() || customer.name}.`
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t.common.viewProfile}
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
      />

      {/* Modal Sheet */}
      <div className="relative z-10 w-full sm:max-w-2xl max-h-[92vh] bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Sticky Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-slate-900 truncate">{customer.name}</h2>
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${riskStyle.bg} ${riskStyle.border} ${riskStyle.text}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${riskStyle.dot}`} />
                  {t.riskLabels[riskLevel]}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-1">
                <CopyableText
                  text={customer.phone}
                  className="font-mono text-xs text-slate-800 bg-slate-100 hover:bg-slate-200 px-2 py-0.5 rounded-md"
                />
                <a
                  href={`tel:${customer.phone}`}
                  aria-label="Call customer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                >
                  <Phone className="w-3 h-3" />
                  <span>Call</span>
                </a>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="w-10 h-10 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Customer KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-[11px] text-slate-500 font-medium">
                {lang === 'bn' ? 'মোট অর্ডার' : 'Total Orders'}
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {customerOrders.length}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/70">
              <div className="text-[11px] text-emerald-800 font-medium">
                {lang === 'bn' ? 'সফল ডেলিভারি' : 'Delivered'}
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-emerald-900 mt-0.5">
                {customer.deliveredCount}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-red-50/60 border border-red-200/70">
              <div className="text-[11px] text-red-800 font-medium">
                {lang === 'bn' ? 'ঘোস্টেড / পাওয়া যায়নি' : 'Ghosted'}
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-red-900 mt-0.5">
                {customer.ghostedCount}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-[11px] text-slate-500 font-medium">
                {lang === 'bn' ? 'মোট খরচ' : 'Lifetime Spent'}
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {formatTaka(customer.totalSpent)}
              </div>
            </div>
          </div>

          {/* Typed Address & Risk Controls (Strictly text address — NO Google Maps coordinates) */}
          <form onSubmit={handleSave} className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-amber-700" />
                <span>
                  {lang === 'bn'
                    ? 'কাস্টমার তথ্য, ঠিকানা ও রিস্ক কন্ট্রোল'
                    : 'Saved Text Address & Risk Controls'}
                </span>
              </h3>
              <span className="text-[11px] text-slate-400">
                {lang === 'bn' ? 'শুধুমাত্র টাইপ করা ঠিকানা' : 'Typed address only'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'bn' ? 'কাস্টমারের নাম' : 'Customer Name'}
                </label>
                <input
                  type="text"
                  disabled={!canManage}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl bg-white disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'bn' ? 'ডেলিভারি এরিয়া / জোন' : 'Delivery Zone'}
                </label>
                <select
                  disabled={!canManage}
                  value={zoneCode}
                  onChange={(e) => setZoneCode(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl bg-white disabled:bg-slate-50"
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.code}>
                      Zone {z.code} — {z.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'bn' ? 'মেস / হল / বাসার ঠিকানা' : 'Mess / Hall / Building Address'}
                </label>
                <input
                  type="text"
                  disabled={!canManage}
                  value={messAddress}
                  onChange={(e) => setMessAddress(e.target.value)}
                  placeholder="e.g. Bismillah Student Mess, Lane 3, Islam Nagar"
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl bg-white disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'bn' ? 'তলা / রুম নম্বর' : 'Floor / Room'}
                </label>
                <input
                  type="text"
                  disabled={!canManage}
                  value={floorRoom}
                  onChange={(e) => setFloorRoom(e.target.value)}
                  placeholder="e.g. 3rd Floor, Room 304"
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl bg-white disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'bn' ? 'সেভ করা ডেলিভারি নোট' : 'Saved Delivery Note'}
                </label>
                <input
                  type="text"
                  disabled={!canManage}
                  value={savedDeliveryNote}
                  onChange={(e) => setSavedDeliveryNote(e.target.value)}
                  placeholder="e.g. Call at main gate"
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl bg-white disabled:bg-slate-50 font-bn"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'bn' ? 'রিস্ক লেভেল' : 'Risk Tier'}
                </label>
                <select
                  disabled={!canManage}
                  value={riskLevel}
                  onChange={(e) => setRiskLevel(e.target.value as RiskLevel)}
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl bg-white disabled:bg-slate-50"
                >
                  <option value="trusted">{t.riskLabels.trusted}</option>
                  <option value="new">{t.riskLabels.new}</option>
                  <option value="medium">{t.riskLabels.medium}</option>
                  <option value="high">{t.riskLabels.high}</option>
                  <option value="blacklisted">{t.riskLabels.blacklisted}</option>
                </select>
              </div>
              <div className="flex items-end">
                <label className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-2.5 text-xs font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManage}
                    checked={forceAdvance}
                    onChange={(e) => setForceAdvance(e.target.checked)}
                    className="w-4 h-4 accent-amber-700"
                  />
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    {lang === 'bn' ? '১০০% অগ্রিম পেমেন্ট বাধ্যতামূলক' : 'Force 100% MFS Advance'}
                  </span>
                </label>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'bn' ? 'অ্যাডমিন নোট (ইন্টারনাল)' : 'Internal Admin Notes'}
                </label>
                <textarea
                  rows={2}
                  disabled={!canManage}
                  value={adminNotes}
                  onChange={(e) => setAdminNotes(e.target.value)}
                  placeholder="Delivery behavior, spice preference, special instructions…"
                  className="w-full px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl bg-white disabled:bg-slate-50"
                />
              </div>
            </div>

            {canManage && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-slate-500">
                  {zoneName} · {messAddress || '—'}
                </span>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{busy ? t.common.saving : t.common.save}</span>
                </button>
              </div>
            )}
          </form>

          {/* Complete Order History */}
          <div className="space-y-3 pt-2 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 inline-flex items-center gap-1.5">
                <ShoppingBag className="w-3.5 h-3.5 text-amber-700" />
                <span>
                  {lang === 'bn' ? 'সম্পূর্ণ অর্ডার হিস্টোরি' : 'Complete Order History'} (
                  {customerOrders.length})
                </span>
              </h3>
            </div>

            {customerOrders.length === 0 ? (
              <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
                {lang === 'bn' ? 'এখনো কোনো অর্ডার নেই।' : 'No orders recorded for this customer yet.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {customerOrders.map((ord) => {
                  const st = getStatusStyle(ord.orderStatus);
                  const dt = new Date(ord.placedAt);
                  const dateLabel = Number.isNaN(dt.getTime())
                    ? ord.placedAt
                    : dt.toLocaleString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      });
                  return (
                    <div
                      key={ord.id}
                      className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs text-slate-900">
                            {ord.boxToken}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${st.bg} ${st.border} ${st.text}`}
                          >
                            {t.statusLabels[ord.orderStatus]}
                          </span>
                          <span className="text-[11px] text-slate-500">{ord.slotTitle}</span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-500">{dateLabel}</span>
                      </div>

                      <div className="text-xs text-slate-700 space-y-0.5">
                        {ord.items.map((it, idx) => (
                          <div key={idx} className="flex justify-between gap-2">
                            <span>
                              {it.menuItemNameEn} ({it.pieceLabelEn}) × {it.quantity}
                            </span>
                            <span className="font-mono tabular-nums text-slate-600">
                              {formatTaka(it.lineTotal)}
                            </span>
                          </div>
                        ))}
                      </div>

                      {(ord.returnReason || ord.returnNote) && (
                        <div className="p-2 rounded-lg bg-red-50 border border-red-200 text-[11px] text-red-950 space-y-0.5">
                          <div className="font-bold flex items-center gap-1.5 text-red-800">
                            <RotateCcw className="w-3 h-3 shrink-0" />
                            <span>
                              {lang === 'bn' ? 'রিটার্ন কারণ:' : 'Return Reason:'}{' '}
                              {ord.returnReason || 'Delivery failed'}
                            </span>
                          </div>
                          {ord.returnNote && <p className="text-red-900">{ord.returnNote}</p>}
                        </div>
                      )}

                      <div className="pt-1.5 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-2 text-slate-600">
                          {ord.mfsTrxId ? (
                            <span className="inline-flex items-center gap-1 font-mono text-slate-800">
                              {ord.paymentStatus === 'verified' ? (
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <AlertTriangle className="w-3 h-3 text-amber-600" />
                              )}
                              <span>{ord.mfsProvider?.toUpperCase()}</span>
                              <CopyableText
                                text={ord.mfsTrxId}
                                className="font-mono text-[11px] bg-white px-1.5 py-0.5 rounded border border-slate-200"
                              />
                              <span>({formatTaka(ord.advancePaid)})</span>
                            </span>
                          ) : (
                            <span>COD Only</span>
                          )}
                          {ord.deliveryNote && (
                            <span className="text-slate-500 font-bn">· Note: {ord.deliveryNote}</span>
                          )}
                        </div>
                        <div className="font-mono tabular-nums font-bold text-slate-900">
                          Total {formatTaka(ord.totalAmount)} · COD {formatTaka(ord.codDue)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
