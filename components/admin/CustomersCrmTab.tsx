'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  MapPin,
  Phone,
  Search,
  ShieldAlert,
  User,
} from 'lucide-react';
import { ADMIN_COPY, getRiskStyle } from '@/lib/admin-i18n';
import { formatTaka } from '@/lib/numerals';
import type { RiskLevel } from '@/lib/types';
import CopyableText from '@/components/ui/CopyableText';
import type { AdminLang, AdminStatePayload } from './types';

interface CustomersCrmTabProps {
  state: AdminStatePayload;
  lang: AdminLang;
  onOpenCustomer: (phone: string) => void;
}

type CrmSort = 'spent_desc' | 'orders_desc' | 'risk_desc' | 'recent' | 'name_asc';

const RISK_WEIGHT: Record<RiskLevel, number> = {
  blacklisted: 5,
  high: 4,
  medium: 3,
  new: 2,
  trusted: 1,
};

export default function CustomersCrmTab({
  state,
  lang,
  onOpenCustomer,
}: CustomersCrmTabProps) {
  const t = ADMIN_COPY[lang];
  const [query, setQuery] = useState('');
  const [riskFilter, setRiskFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<CrmSort>('spent_desc');

  const orderCountByPhone = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const o of state.orders) {
      counts[o.customerPhone] = (counts[o.customerPhone] || 0) + 1;
    }
    return counts;
  }, [state.orders]);

  const customersList = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = Object.values(state.customers).filter((c) => {
      if (riskFilter !== 'all' && c.riskLevel !== riskFilter) return false;
      if (q) {
        const hay = `${c.name} ${c.phone} ${c.messAddress} ${c.floorRoom} ${c.savedDeliveryNote || ''} ${c.adminNotes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'orders_desc') {
        return (orderCountByPhone[b.phone] || 0) - (orderCountByPhone[a.phone] || 0);
      }
      if (sortBy === 'risk_desc') {
        const diff = RISK_WEIGHT[b.riskLevel] - RISK_WEIGHT[a.riskLevel];
        return diff !== 0 ? diff : b.ghostedCount - a.ghostedCount;
      }
      if (sortBy === 'recent') {
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }
      if (sortBy === 'name_asc') {
        return a.name.localeCompare(b.name);
      }
      return b.totalSpent - a.totalSpent;
    });
  }, [state.customers, riskFilter, query, sortBy, orderCountByPhone]);

  const summary = useMemo(() => {
    const all = Object.values(state.customers);
    return {
      total: all.length,
      trusted: all.filter((c) => c.riskLevel === 'trusted').length,
      highRisk: all.filter((c) => c.riskLevel === 'high' || c.riskLevel === 'blacklisted').length,
      forceAdv: all.filter((c) => c.forceAdvance).length,
    };
  }, [state.customers]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">
          {lang === 'bn' ? 'কাস্টমার CRM ও রিস্ক প্রোটেকশন' : 'Customer CRM & Risk Protection'}
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          {lang === 'bn'
            ? 'কাস্টমারের টাইপ করা ঠিকানা, রিস্ক প্রোফাইল ও সম্পূর্ণ অর্ডার হিস্টোরি — ক্লিক করে বিস্তারিত দেখুন বা এডিট করুন।'
            : 'Complete customer directory with typed text addresses only (no GPS pins), risk tier controls, and full order history.'}
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-500 font-medium">
            {lang === 'bn' ? 'মোট কাস্টমার' : 'Total Customers'}
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {summary.total}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-500 font-medium">
            {lang === 'bn' ? 'বিশ্বস্ত কাস্টমার' : 'Trusted Regulars'}
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-800 mt-0.5">
            {summary.trusted}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-500 font-medium">
            {lang === 'bn' ? 'হাই রিস্ক / ব্ল্যাকলিস্ট' : 'High Risk / Blocked'}
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-red-800 mt-0.5">
            {summary.highRisk}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-500 font-medium">
            {lang === 'bn' ? '১০০% অগ্রিম লক' : '100% Advance Locked'}
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-amber-800 mt-0.5">
            {summary.forceAdv}
          </div>
        </div>
      </div>

      {/* Search, Filter & Sort Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <div className="sm:col-span-6 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              lang === 'bn'
                ? 'নাম, ফোন নম্বর, মেস/হল ঠিকানা বা নোট খুঁজুন…'
                : 'Search name, phone, typed mess/hall address, notes…'
            }
            className="w-full min-h-[42px] pl-9 pr-3 py-2 text-base sm:text-xs border border-slate-200 rounded-xl bg-white"
          />
        </div>
        <div className="sm:col-span-3">
          <select
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value)}
            className="w-full min-h-[42px] px-3 py-2 text-base sm:text-xs border border-slate-200 rounded-xl bg-white"
          >
            <option value="all">{lang === 'bn' ? 'সব রিস্ক লেভেল' : 'All Risk Tiers'}</option>
            <option value="trusted">{t.riskLabels.trusted}</option>
            <option value="new">{t.riskLabels.new}</option>
            <option value="medium">{t.riskLabels.medium}</option>
            <option value="high">{t.riskLabels.high}</option>
            <option value="blacklisted">{t.riskLabels.blacklisted}</option>
          </select>
        </div>
        <div className="sm:col-span-3 relative flex items-center">
          <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as CrmSort)}
            className="w-full min-h-[42px] pl-8 pr-3 py-2 text-base sm:text-xs border border-slate-200 rounded-xl bg-white"
          >
            <option value="spent_desc">{lang === 'bn' ? 'সর্বোচ্চ খরচ আগে' : 'Highest Lifetime Spent'}</option>
            <option value="orders_desc">{lang === 'bn' ? 'সর্বোচ্চ অর্ডার আগে' : 'Most Orders'}</option>
            <option value="risk_desc">{lang === 'bn' ? 'হাই রিস্ক আগে' : 'Highest Risk'}</option>
            <option value="recent">{lang === 'bn' ? 'সাম্প্রতিক অ্যাক্টিভ' : 'Most Recent'}</option>
            <option value="name_asc">{lang === 'bn' ? 'নাম (A-Z)' : 'Name (A-Z)'}</option>
          </select>
        </div>
      </div>

      {/* Desktop Structured Table + Mobile Stacked Cards */}
      {customersList.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
          {t.common.noResults}
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3">{lang === 'bn' ? 'কাস্টমার' : 'Customer'}</th>
                    <th className="px-4 py-3">{lang === 'bn' ? 'সেভ করা ঠিকানা (টেক্সট)' : 'Saved Text Address'}</th>
                    <th className="px-4 py-3">{lang === 'bn' ? 'রিস্ক' : 'Risk Tier'}</th>
                    <th className="px-4 py-3 text-right">{lang === 'bn' ? 'অর্ডার / সফল' : 'Orders / Deliv.'}</th>
                    <th className="px-4 py-3 text-right">{lang === 'bn' ? 'মোট খরচ' : 'Spent'}</th>
                    <th className="px-4 py-3 text-right">{lang === 'bn' ? 'অ্যাকশন' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {customersList.map((c) => {
                    const riskStyle = getRiskStyle(c.riskLevel);
                    const totalOrds = orderCountByPhone[c.phone] || 0;
                    return (
                      <tr
                        key={c.phone}
                        onClick={() => onOpenCustomer(c.phone)}
                        className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                      >
                        <td className="px-4 py-3.5">
                          <div className="font-bold text-slate-900">{c.name}</div>
                          <div className="mt-0.5">
                            <CopyableText
                              text={c.phone}
                              className="font-mono text-[11px] text-slate-600 bg-slate-100 hover:bg-slate-200 px-1.5 py-0.5 rounded"
                            />
                          </div>
                        </td>
                        <td className="px-4 py-3.5 max-w-xs">
                          <div className="text-slate-800 truncate">
                            <span className="font-semibold text-slate-600">Zone {c.zoneCode}:</span>{' '}
                            {c.messAddress || '—'}
                          </div>
                          {(c.floorRoom || c.savedDeliveryNote) && (
                            <div className="text-[11px] text-slate-500 truncate mt-0.5 font-bn">
                              {[c.floorRoom, c.savedDeliveryNote].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${riskStyle.bg} ${riskStyle.border} ${riskStyle.text}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${riskStyle.dot}`} />
                              {t.riskLabels[c.riskLevel]}
                            </span>
                            {c.forceAdvance && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-800">
                                <ShieldAlert className="w-3 h-3" />
                                100% Adv.
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                          <div className="font-bold text-slate-900">{totalOrds}</div>
                          <div className="text-[11px] text-slate-500">
                            {c.deliveredCount}✓ / {c.ghostedCount}✕
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums font-bold text-slate-900">
                          {formatTaka(c.totalSpent)}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenCustomer(c.phone);
                            }}
                            className="min-h-[34px] px-3 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <User className="w-3.5 h-3.5 text-amber-700" />
                            <span>{lang === 'bn' ? 'প্রোফাইল ও হিস্টোরি' : 'Profile & History'}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Stacked Cards */}
          <div className="md:hidden space-y-3">
            {customersList.map((c) => {
              const riskStyle = getRiskStyle(c.riskLevel);
              const totalOrds = orderCountByPhone[c.phone] || 0;
              return (
                <div
                  key={c.phone}
                  onClick={() => onOpenCustomer(c.phone)}
                  className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 active:bg-slate-50 cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900">{c.name}</div>
                      <div className="mt-1">
                        <CopyableText
                          text={c.phone}
                          className="font-mono text-xs text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md"
                        />
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${riskStyle.bg} ${riskStyle.border} ${riskStyle.text}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${riskStyle.dot}`} />
                      {t.riskLabels[c.riskLevel]}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span>
                      Zone {c.zoneCode} · {c.messAddress}
                      {c.floorRoom ? `, ${c.floorRoom}` : ''}
                    </span>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="font-mono tabular-nums text-slate-600">
                      {totalOrds} orders · {c.deliveredCount}✓/{c.ghostedCount}✕
                    </span>
                    <span className="font-mono tabular-nums font-bold text-slate-900">
                      {formatTaka(c.totalSpent)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
