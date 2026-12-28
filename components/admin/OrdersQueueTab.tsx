'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Calendar,
  CheckCircle2,
  CheckSquare,
  MapPin,
  Package,
  Phone,
  RotateCcw,
  Search,
  ShieldAlert,
  Square,
  Truck,
  User,
  XCircle,
} from 'lucide-react';
import {
  ADMIN_COPY,
  getLocalDateStr,
  getRiskStyle,
  getStatusStyle,
} from '@/lib/admin-i18n';
import { formatTaka } from '@/lib/numerals';
import type { OrderStatus, RiskLevel } from '@/lib/types';
import CopyableText from '@/components/ui/CopyableText';
import type { AdminActionRunner, AdminLang, AdminStatePayload } from './types';

interface OrdersQueueTabProps {
  state: AdminStatePayload;
  canManage: boolean;
  busy: boolean;
  lang: AdminLang;
  onRunAction: AdminActionRunner;
  onOpenCustomer: (phone: string) => void;
  onOpenRiderProfile?: (riderId: string) => void;
}

type DatePreset = 'today' | 'yesterday' | 'last7' | 'all' | 'custom';
type SortOption = 'newest' | 'oldest' | 'amount_desc' | 'risk_desc' | 'status';

const RISK_PRIORITY: Record<RiskLevel, number> = {
  blacklisted: 5,
  high: 4,
  medium: 3,
  new: 2,
  trusted: 1,
};

const STATUS_PRIORITY: Record<OrderStatus, number> = {
  pending: 1,
  approved: 2,
  packed: 3,
  out_for_delivery: 4,
  returned: 5,
  unreachable: 6,
  delivered: 7,
  cancelled: 8,
  rejected: 9,
};

export default function OrdersQueueTab({
  state,
  canManage,
  busy,
  lang,
  onRunAction,
  onOpenCustomer,
  onOpenRiderProfile,
}: OrdersQueueTabProps) {
  const t = ADMIN_COPY[lang];
  const [datePreset, setDatePreset] = useState<DatePreset>('today');
  const [customDate, setCustomDate] = useState<string>(() => getLocalDateStr(0));
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [query, setQuery] = useState('');

  const todayStr = getLocalDateStr(0);
  const yesterdayStr = getLocalDateStr(1);
  const [sevenDaysAgoMs] = useState<number>(() => Date.now() - 7 * 86_400_000);

  const filteredOrders = useMemo(() => {
    const q = query.trim().toLowerCase();

    const matches = state.orders.filter((ord) => {
      const ordDate = getLocalDateStr(ord.placedAt);
      if (datePreset === 'today' && ordDate !== todayStr) return false;
      if (datePreset === 'yesterday' && ordDate !== yesterdayStr) return false;
      if (datePreset === 'last7' && new Date(ord.placedAt).getTime() < sevenDaysAgoMs) return false;
      if (datePreset === 'custom' && customDate && ordDate !== customDate) return false;

      if (statusFilter === 'pending_mfs') {
        if (ord.paymentStatus !== 'pending_verify') return false;
      } else if (statusFilter === 'issues') {
        if (!['returned', 'unreachable', 'cancelled', 'rejected'].includes(ord.orderStatus)) {
          return false;
        }
      } else if (statusFilter !== 'all' && ord.orderStatus !== statusFilter) {
        return false;
      }

      if (q) {
        const hay = `${ord.boxToken} ${ord.customerName} ${ord.customerPhone} ${ord.messAddress} ${ord.zoneName} ${ord.mfsTrxId || ''} ${ord.returnReason || ''} ${ord.returnNote || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...matches].sort((a, b) => {
      if (sortBy === 'oldest') {
        return new Date(a.placedAt).getTime() - new Date(b.placedAt).getTime();
      }
      if (sortBy === 'amount_desc') {
        return b.totalAmount - a.totalAmount;
      }
      if (sortBy === 'risk_desc') {
        const ra = RISK_PRIORITY[state.customers[a.customerPhone]?.riskLevel || 'new'];
        const rb = RISK_PRIORITY[state.customers[b.customerPhone]?.riskLevel || 'new'];
        if (rb !== ra) return rb - ra;
        return new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime();
      }
      if (sortBy === 'status') {
        const sa = STATUS_PRIORITY[a.orderStatus] ?? 9;
        const sb = STATUS_PRIORITY[b.orderStatus] ?? 9;
        if (sa !== sb) return sa - sb;
        return new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime();
      }
      return new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime();
    });
  }, [
    state.orders,
    state.customers,
    datePreset,
    customDate,
    statusFilter,
    sortBy,
    query,
    todayStr,
    yesterdayStr,
    sevenDaysAgoMs,
  ]);

  const kpis = useMemo(() => {
    const pending = filteredOrders.filter((o) => o.orderStatus === 'pending').length;
    const mfsPending = filteredOrders.filter((o) => o.paymentStatus === 'pending_verify').length;
    const active = filteredOrders.filter((o) =>
      ['approved', 'packed', 'out_for_delivery'].includes(o.orderStatus)
    ).length;
    const delivered = filteredOrders.filter((o) => o.orderStatus === 'delivered').length;
    const revenue = filteredOrders
      .filter((o) => !['cancelled', 'rejected'].includes(o.orderStatus))
      .reduce((s, o) => s + o.totalAmount, 0);
    return { pending, mfsPending, active, delivered, revenue };
  }, [filteredOrders]);

  const activeRiders = state.riders.filter((r) => r.active);
  const [selectedBulkRider, setSelectedBulkRider] = useState<Record<string, string>>({});

  const packedByZone = useMemo(() => {
    const groups = new Map<
      string,
      { zoneCode: string; zoneName: string; orders: typeof filteredOrders }
    >();
    for (const o of filteredOrders) {
      if (o.orderStatus !== 'packed') continue;
      const existing = groups.get(o.zoneCode);
      if (existing) {
        existing.orders.push(o);
      } else {
        groups.set(o.zoneCode, {
          zoneCode: o.zoneCode,
          zoneName: o.zoneName || o.zoneCode,
          orders: [o],
        });
      }
    }
    return Array.from(groups.values()).sort((a, b) => b.orders.length - a.orders.length);
  }, [filteredOrders]);

  const getSmartRiderId = (zoneCode: string): string => {
    const chosen = selectedBulkRider[zoneCode];
    if (chosen && activeRiders.some((r) => r.id === chosen)) return chosen;
    const zoneMatch = activeRiders.find((r) => r.assignedZoneCodes.includes(zoneCode));
    return zoneMatch?.id ?? activeRiders[0]?.id ?? '';
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            {lang === 'bn' ? 'লাইভ অর্ডার কিউ ও MFS ভেরিফিকেশন' : 'Live Order Queue & MFS Verification'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {lang === 'bn'
              ? 'তারিখ ও রিস্ক অনুযায়ী অর্ডার দেখুন, MFS যাচাই করুন এবং এক ক্লিকে কাস্টমার প্রোফাইল খুলুন।'
              : 'Verify MFS TrxIDs, monitor customer risk on every order, and click any customer to inspect full history.'}
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-500">
          {filteredOrders.length} {lang === 'bn' ? 'টি অর্ডার দেখানো হচ্ছে' : 'orders shown'}
        </div>
      </div>

      {/* Crisp KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">
            {lang === 'bn' ? 'পেন্ডিং রিভিউ' : 'Pending Review'}
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-amber-800 mt-0.5">
            {kpis.pending}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">
            {lang === 'bn' ? 'MFS যাচাই বাকি' : 'MFS Pending'}
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {kpis.mfsPending}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">
            {lang === 'bn' ? 'চলমান / ডেলিভারি' : 'In Progress'}
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-blue-800 mt-0.5">
            {kpis.active}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">
            {lang === 'bn' ? 'ডেলিভারি সম্পন্ন' : 'Delivered'}
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-800 mt-0.5">
            {kpis.delivered}
          </div>
        </div>
        <div className="col-span-2 sm:col-span-1 bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">
            {lang === 'bn' ? 'ফিল্টারকৃত সেলস' : 'Filtered Sales'}
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {formatTaka(kpis.revenue)}
          </div>
        </div>
      </div>

      {/* Unified Filter & Sort Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 space-y-3">
        {/* Row 1: Date Presets + Exact Date Picker */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['today', t.datePresets.today],
                ['yesterday', t.datePresets.yesterday],
                ['last7', t.datePresets.last7],
                ['all', t.datePresets.all],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setDatePreset(key)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  datePreset === key
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="date"
              value={customDate}
              onChange={(e) => {
                setCustomDate(e.target.value);
                setDatePreset('custom');
              }}
              aria-label="Filter by exact date"
              className="min-h-[38px] px-2.5 py-1 text-base sm:text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-800"
            />
          </div>
        </div>

        {/* Row 2: Search + Status Filter + Sort */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.common.searchPlaceholder}
              className="w-full min-h-[42px] pl-9 pr-3 py-2 text-base sm:text-xs border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-amber-700"
            />
          </div>

          <div className="sm:col-span-4">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by order status"
              className="w-full min-h-[42px] px-3 py-2 text-base sm:text-xs border border-slate-200 rounded-xl bg-white text-slate-800"
            >
              <option value="all">{lang === 'bn' ? 'সব স্ট্যাটাস' : 'All Statuses'}</option>
              <option value="pending_mfs">
                {lang === 'bn' ? 'MFS যাচাই পেন্ডিং' : 'MFS Pending Verification'}
              </option>
              <option value="pending">{t.statusLabels.pending}</option>
              <option value="approved">{t.statusLabels.approved}</option>
              <option value="packed">{t.statusLabels.packed}</option>
              <option value="out_for_delivery">{t.statusLabels.out_for_delivery}</option>
              <option value="delivered">{t.statusLabels.delivered}</option>
              <option value="returned">{t.statusLabels.returned}</option>
              <option value="issues">
                {lang === 'bn' ? 'রিটার্ন / সমস্যা / বাতিল' : 'Returned / Unreachable / Cancelled'}
              </option>
            </select>
          </div>

          <div className="sm:col-span-3 relative flex items-center">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label={t.common.sortBy}
              className="w-full min-h-[42px] pl-8 pr-3 py-2 text-base sm:text-xs border border-slate-200 rounded-xl bg-white text-slate-800"
            >
              <option value="newest">{lang === 'bn' ? 'নতুন অর্ডার আগে' : 'Newest First'}</option>
              <option value="oldest">{lang === 'bn' ? 'পুরোনো অর্ডার আগে' : 'Oldest First'}</option>
              <option value="amount_desc">{lang === 'bn' ? 'বেশি বিল আগে' : 'Highest Bill'}</option>
              <option value="risk_desc">{lang === 'bn' ? 'হাই রিস্ক আগে' : 'Highest Risk First'}</option>
              <option value="status">{lang === 'bn' ? 'স্ট্যাটাস অনুযায়ী' : 'By Order Stage'}</option>
            </select>
          </div>
        </div>
      </div>

      {/* Bulk Dispatch Packed Orders by Zone */}
      {canManage && packedByZone.length > 0 && (
        <section className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-amber-700 text-white flex items-center justify-center shrink-0">
                <Truck className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-amber-950">
                  {lang === 'bn'
                    ? 'জোন অনুযায়ী প্যাকড অর্ডার এক ক্লিকে ডিসপ্যাচ'
                    : 'Bulk Dispatch Packed Orders by Zone'}
                </h2>
                <p className="text-[11px] text-amber-900">
                  {lang === 'bn'
                    ? 'প্রতি জোনের সব প্যাকড অর্ডার একসাথে নির্দিষ্ট রাইডারকে অ্যাসাইন করুন।'
                    : 'Assign all packed boxes in each zone to a rider and dispatch immediately.'}
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-white border border-amber-200 text-xs font-mono font-bold text-amber-900">
              {packedByZone.reduce((sum, g) => sum + g.orders.length, 0)} packed
            </span>
          </div>

          {activeRiders.length === 0 ? (
            <p className="text-xs text-amber-900 bg-white/80 border border-amber-200 rounded-xl px-3 py-2">
              {lang === 'bn'
                ? 'কোনো সক্রিয় রাইডার নেই। আগে Accounts & Riders ট্যাব থেকে রাইডার সক্রিয় করুন।'
                : 'No active riders available. Activate a rider under Accounts & Riders first.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
              {packedByZone.map((group) => {
                const riderId = getSmartRiderId(group.zoneCode);
                const riderObj = activeRiders.find((r) => r.id === riderId);
                return (
                  <div
                    key={group.zoneCode}
                    className="bg-white border border-amber-200/90 rounded-xl p-3 flex flex-col gap-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[10px] font-bold">
                            {group.zoneCode}
                          </span>
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {group.zoneName}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {group.orders.slice(0, 6).map((o) => (
                            <span
                              key={o.id}
                              className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-semibold text-slate-700"
                            >
                              #{o.boxToken}
                            </span>
                          ))}
                          {group.orders.length > 6 && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-mono text-slate-500">
                              +{group.orders.length - 6}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="text-xs font-mono font-bold text-amber-800 shrink-0">
                        {group.orders.length} box{group.orders.length > 1 ? 'es' : ''}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <select
                        value={riderId}
                        onChange={(e) =>
                          setSelectedBulkRider((prev) => ({
                            ...prev,
                            [group.zoneCode]: e.target.value,
                          }))
                        }
                        aria-label={`Select rider for ${group.zoneCode}`}
                        className="flex-1 min-h-[38px] px-2.5 py-1.5 text-base sm:text-xs border border-slate-200 rounded-lg bg-white text-slate-800"
                      >
                        {activeRiders.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                            {r.assignedZoneCodes.includes(group.zoneCode) ? ' ★' : ''}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busy || !riderId}
                        onClick={() =>
                          onRunAction(
                            'bulk_assign_zone_rider',
                            {
                              zoneCode: group.zoneCode,
                              riderId,
                              orderIds: group.orders.map((o) => o.id),
                            },
                            `Dispatched ${group.orders.length} packed order(s) in ${group.zoneCode} to ${riderObj?.name || 'rider'}.`
                          )
                        }
                        className="min-h-[38px] px-3.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>
                          {lang === 'bn' ? 'সব অ্যাসাইন ও ডিসপ্যাচ' : 'Assign All & Dispatch'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Order Queue Cards */}
      {filteredOrders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
          {t.common.noResults}
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredOrders.map((ord) => {
            const cust = state.customers[ord.customerPhone];
            const risk: RiskLevel = cust?.riskLevel || 'new';
            const riskStyle = getRiskStyle(risk);
            const statusStyle = getStatusStyle(ord.orderStatus);
            const placedDate = new Date(ord.placedAt);
            const timeLabel = Number.isNaN(placedDate.getTime())
              ? ord.placedAt
              : placedDate.toLocaleString('en-GB', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                });

            return (
              <article
                key={ord.id}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden transition-colors hover:border-slate-300"
              >
                {/* Top Header Row: Token, Status, Slot, Time & Customer Risk */}
                <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2.5 bg-slate-50/50">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-sm text-slate-900">
                      {ord.boxToken}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusStyle.bg} ${statusStyle.border} ${statusStyle.text}`}
                    >
                      {t.statusLabels[ord.orderStatus]}
                    </span>
                    <span className="text-xs text-slate-500">
                      {ord.slotTitle} · Zone {ord.zoneCode}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Prominent Customer Risk Indicator on Every Card */}
                    <button
                      type="button"
                      onClick={() => onOpenCustomer(ord.customerPhone)}
                      title="Open customer profile & risk history"
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-opacity hover:opacity-85 ${riskStyle.bg} ${riskStyle.border} ${riskStyle.text}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${riskStyle.dot}`} />
                      <span>{t.riskLabels[risk]}</span>
                      {cust && (
                        <span className="font-mono tabular-nums opacity-80">
                          · {cust.deliveredCount}✓/{cust.ghostedCount}✕
                        </span>
                      )}
                    </button>
                    <span className="text-[11px] font-mono text-slate-500">{timeLabel}</span>
                  </div>
                </div>

                {/* Main Card Body */}
                <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4">
                  {/* Left: Customer Info (One-Click Profile Popup) + Address */}
                  <div className="lg:col-span-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenCustomer(ord.customerPhone)}
                          className="text-sm font-bold text-slate-900 hover:text-amber-800 inline-flex items-center gap-1.5 text-left cursor-pointer group"
                        >
                          <span className="truncate group-hover:underline">{ord.customerName}</span>
                        </button>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <CopyableText
                            text={ord.customerPhone}
                            className="font-mono text-xs text-slate-800 bg-slate-100 hover:bg-slate-200 px-2 py-0.5 rounded-md"
                          />
                          <a
                            href={`tel:${ord.customerPhone}`}
                            aria-label={`Call ${ord.customerName}`}
                            className="w-7 h-7 rounded-md border border-slate-200 hover:bg-emerald-50 text-emerald-700 inline-flex items-center justify-center"
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenCustomer(ord.customerPhone)}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <User className="w-3.5 h-3.5 text-amber-700" />
                        <span>{lang === 'bn' ? 'প্রোফাইল' : 'Profile'}</span>
                      </button>
                    </div>

                    <div className="text-xs text-slate-600 space-y-1.5 pt-1">
                      <div className="flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span>
                          {ord.messAddress}
                          {ord.floorRoom ? ` · ${ord.floorRoom}` : ''}
                        </span>
                      </div>
                      {ord.deliveryNote && (
                        <div className="text-[11px] text-amber-900 bg-amber-50/70 border border-amber-200/70 rounded-lg px-2.5 py-1.5 font-bn">
                          <span className="font-semibold">
                            {lang === 'bn' ? 'ডেলিভারি নোট: ' : 'Delivery Note: '}
                          </span>
                          {ord.deliveryNote}
                        </div>
                      )}
                      {ord.kitchenNote && (
                        <div className="text-[11px] text-slate-600">
                          <span className="font-semibold">Kitchen Note: </span>
                          {ord.kitchenNote}
                        </div>
                      )}
                      {ord.assignedRiderName && (
                        <div className="pt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                          <Truck className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                          <button
                            type="button"
                            onClick={() =>
                              ord.assignedRiderId && onOpenRiderProfile?.(ord.assignedRiderId)
                            }
                            className="font-semibold text-slate-800 hover:text-amber-800 hover:underline cursor-pointer"
                          >
                            {ord.assignedRiderName}
                          </button>
                          {ord.assignedRiderPhone && (
                            <CopyableText
                              text={ord.assignedRiderPhone}
                              className="font-mono text-[11px] text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded"
                            />
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Center: Itemized Meal Breakdown + Per-Item Packing Verification Checklist */}
                  <div className="lg:col-span-4 lg:border-x lg:border-slate-100 lg:px-4 space-y-2">
                    {(() => {
                      const packedSet = new Set(ord.packedItemIndices || []);
                      const totalItems = ord.items.length;
                      const packedCount = ord.items.filter((_, i) => packedSet.has(i)).length;
                      const showInteractiveChecklist = ord.orderStatus === 'approved';
                      const showPackedDone = ['packed', 'out_for_delivery', 'delivered'].includes(
                        ord.orderStatus
                      );

                      return (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                              {lang === 'bn' ? 'অর্ডারকৃত খাবার' : 'Ordered Items'} ({ord.totalBoxes}{' '}
                              {lang === 'bn' ? 'প্যাক' : 'packs'})
                            </span>
                            {showInteractiveChecklist && (
                              <span
                                className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md ${
                                  packedCount === totalItems
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-900'
                                }`}
                              >
                                {packedCount}/{totalItems}{' '}
                                {lang === 'bn' ? 'প্যাক চেক' : 'packed'}
                              </span>
                            )}
                          </div>

                          <div className="space-y-1.5 text-xs">
                            {ord.items.map((it, idx) => {
                              const isChecked = packedSet.has(idx) || showPackedDone;
                              if (showInteractiveChecklist) {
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
                                    className={`w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-2 text-left transition-colors cursor-pointer disabled:opacity-50 ${
                                      isChecked
                                        ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                                        : 'bg-white border-slate-200 hover:border-amber-400 text-slate-800'
                                    }`}
                                  >
                                    <span className="inline-flex items-center gap-2 min-w-0">
                                      {isChecked ? (
                                        <CheckSquare className="w-4 h-4 text-emerald-700 shrink-0" />
                                      ) : (
                                        <Square className="w-4 h-4 text-slate-400 shrink-0" />
                                      )}
                                      <span
                                        className={`font-medium truncate ${
                                          isChecked ? 'line-through opacity-80' : ''
                                        }`}
                                      >
                                        {it.menuItemNameEn}{' '}
                                        <span className="text-slate-500 font-normal">
                                          ({it.pieceLabelEn} × {it.quantity})
                                        </span>
                                      </span>
                                    </span>
                                    <span className="font-mono tabular-nums text-slate-700 shrink-0">
                                      {formatTaka(it.lineTotal)}
                                    </span>
                                  </button>
                                );
                              }

                              return (
                                <div key={idx} className="flex items-center justify-between gap-2">
                                  <span className="text-slate-800 font-medium inline-flex items-center gap-1.5 min-w-0">
                                    {showPackedDone && (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                    )}
                                    <span className="truncate">
                                      {it.menuItemNameEn}{' '}
                                      <span className="text-slate-500 font-normal">
                                        ({it.pieceLabelEn} × {it.quantity})
                                      </span>
                                    </span>
                                  </span>
                                  <span className="font-mono tabular-nums text-slate-700 shrink-0">
                                    {formatTaka(it.lineTotal)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </>
                      );
                    })()}
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                      <span>
                        Pack {formatTaka(ord.packagingFee)} · Del{' '}
                        {ord.freeDeliveryApplied ? 'Free' : formatTaka(ord.deliveryFee)}
                      </span>
                      <span className="font-mono tabular-nums font-bold text-slate-900 text-sm">
                        {formatTaka(ord.totalAmount)}
                      </span>
                    </div>
                  </div>

                  {/* Right: MFS Payment Verification & COD Breakdown + Return Reason Banner */}
                  <div className="lg:col-span-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500 font-medium">
                        {lang === 'bn' ? 'পেমেন্ট ও COD' : 'Payment & COD'}
                      </span>
                      <span className="font-mono tabular-nums font-bold text-amber-900">
                        COD: {formatTaka(ord.codDue)}
                      </span>
                    </div>

                    {ord.mfsTrxId ? (
                      <div
                        className={`p-2.5 rounded-xl border text-xs space-y-1.5 ${
                          ord.paymentStatus === 'verified'
                            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                            : ord.paymentStatus === 'flagged_fake'
                              ? 'bg-red-50 border-red-200 text-red-950'
                              : 'bg-amber-50/70 border-amber-200 text-amber-950'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold uppercase">
                            {ord.mfsProvider || 'MFS'} · {formatTaka(ord.advancePaid)}
                          </span>
                          <span className="text-[10px] font-semibold uppercase">
                            {ord.paymentStatus.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] flex flex-wrap items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1">
                            <span>TrxID:</span>
                            <CopyableText
                              text={ord.mfsTrxId}
                              className="font-mono font-bold bg-white/80 px-1.5 py-0.5 rounded border border-slate-200/70"
                            />
                          </span>
                          {ord.mfsSenderNumber && (
                            <span className="inline-flex items-center gap-1">
                              <span>From:</span>
                              <CopyableText
                                text={ord.mfsSenderNumber}
                                className="font-mono bg-white/80 px-1.5 py-0.5 rounded border border-slate-200/70"
                              />
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-600">
                        Full Cash on Delivery ({formatTaka(ord.codDue)})
                      </div>
                    )}

                    {/* Highlighted Delivery Return / Problem Reason Callout */}
                    {(ord.returnReason || ord.returnNote) && (
                      <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-[11px] text-red-950 space-y-1">
                        <div className="font-bold flex items-center gap-1.5 text-red-800">
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {lang === 'bn' ? 'রিটার্ন / ডেলিভারি সমস্যা:' : 'Delivery Return Reason:'}{' '}
                            {ord.returnReason || 'Returned'}
                          </span>
                        </div>
                        {ord.returnNote && <p className="text-red-900">{ord.returnNote}</p>}
                      </div>
                    )}

                    {/* Risk / Mismatch Warnings */}
                    {ord.warningFlags.length > 0 && (
                      <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-[11px] text-red-900 space-y-1">
                        {ord.warningFlags.map((flag, i) => (
                          <div key={i} className="flex items-start gap-1.5 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600" />
                            <span>{flag}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {ord.refundStatus !== 'none' && (
                      <div className="text-[11px] font-medium text-amber-900 flex items-center justify-between bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                        <span>
                          Refund: {ord.refundStatus === 'refunded' ? `Done (${ord.refundTrxId})` : `Due (${formatTaka(ord.advancePaid)})`}
                        </span>
                        {canManage && ord.refundStatus === 'refund_due' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              onRunAction(
                                'update_order',
                                { orderId: ord.id, refundStatus: 'refunded' },
                                `Marked ${ord.boxToken} refunded.`
                              )
                            }
                            className="text-amber-950 underline font-semibold cursor-pointer"
                          >
                            Mark Refunded
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Footer Bar */}
                <div className="px-4 sm:px-5 py-3 border-t border-slate-100 bg-white flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {canManage && ord.orderStatus === 'pending' && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            onRunAction(
                              'update_order',
                              {
                                orderId: ord.id,
                                orderStatus: 'approved',
                                paymentStatus: ord.mfsTrxId ? 'verified' : 'cod_only',
                              },
                              `Approved ${ord.boxToken}.`
                            )
                          }
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {ord.mfsTrxId
                              ? lang === 'bn'
                                ? 'MFS ভেরিফাই ও অ্যাপ্রুভ'
                                : 'Verify MFS & Approve'
                              : lang === 'bn'
                                ? 'অর্ডার অ্যাপ্রুভ'
                                : 'Approve Order'}
                          </span>
                        </button>

                        {ord.mfsTrxId && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              onRunAction(
                                'update_order',
                                {
                                  orderId: ord.id,
                                  paymentStatus: 'flagged_fake',
                                  orderStatus: 'rejected',
                                },
                                `Flagged fake TrxID & rejected ${ord.boxToken}.`
                              )
                            }
                            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>{lang === 'bn' ? 'ভুয়া TrxID' : 'Flag Fake TrxID'}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            onRunAction(
                              'update_order',
                              { orderId: ord.id, orderStatus: 'rejected' },
                              `Rejected ${ord.boxToken}.`
                            )
                          }
                          className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{lang === 'bn' ? 'রিজেক্ট' : 'Reject'}</span>
                        </button>
                      </>
                    )}

                    {ord.orderStatus === 'approved' && (() => {
                      const packedSet = new Set(ord.packedItemIndices || []);
                      const allPacked =
                        ord.items.length > 0 && ord.items.every((_, idx) => packedSet.has(idx));
                      return (
                        <div className="flex flex-wrap items-center gap-2">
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
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Package className="w-3.5 h-3.5" />
                            <span>{lang === 'bn' ? 'প্যাকড মার্ক করুন' : 'Mark Packed'}</span>
                          </button>
                          {!allPacked && (
                            <span className="text-[11px] text-amber-800 font-medium">
                              {lang === 'bn'
                                ? 'প্যাক করতে সব আইটেম টিক দিন'
                                : 'Tick all items above to pack'}
                            </span>
                          )}
                        </div>
                      );
                    })()}

                    {canManage && ord.orderStatus === 'out_for_delivery' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          onRunAction(
                            'update_order',
                            {
                              orderId: ord.id,
                              orderStatus: 'delivered',
                              cashCollected: ord.codDue,
                            },
                            `Marked ${ord.boxToken} delivered.`
                          )
                        }
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'ডেলিভার্ড' : 'Mark Delivered'}</span>
                      </button>
                    )}
                  </div>

                  {/* Rider Assignment Dropdown */}
                  {canManage &&
                    ['approved', 'packed', 'out_for_delivery'].includes(ord.orderStatus) && (
                      <div className="flex items-center gap-2">
                        <Truck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <select
                          value={ord.assignedRiderId || ''}
                          disabled={busy}
                          onChange={(e) =>
                            onRunAction(
                              'update_order',
                              { orderId: ord.id, assignedRiderId: e.target.value },
                              e.target.value
                                ? `Assigned rider to ${ord.boxToken}.`
                                : `Unassigned rider from ${ord.boxToken}.`
                            )
                          }
                          aria-label="Assign rider"
                          className="min-h-[38px] px-2.5 py-1 text-base sm:text-xs border border-slate-200 rounded-lg bg-white text-slate-800"
                        >
                          <option value="">
                            {lang === 'bn' ? 'রাইডার নির্বাচন…' : 'Assign rider…'}
                          </option>
                          {activeRiders.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name} ({r.assignedZoneCodes.join(', ')})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
