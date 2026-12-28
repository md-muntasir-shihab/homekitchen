'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  History,
  MapPin,
  Radio,
  Save,
  Search,
  Settings2,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { getLocalDateStr } from '@/lib/admin-i18n';
import { formatTaka } from '@/lib/numerals';
import type {
  DeliveryZone,
  OrderRecord,
  RiderAccount,
  RiderActivityLog,
  RiderSettlementRecord,
  SettlementPaymentMethod,
} from '@/lib/types';
import CopyableText from '@/components/ui/CopyableText';
import AdminFleetMap from '@/components/maps/AdminFleetMap';
import type { AdminActionRunner, AdminLang } from './types';

interface RiderProfileModalProps {
  rider: RiderAccount | null;
  orders: OrderRecord[];
  activityLogs: RiderActivityLog[];
  settlements: RiderSettlementRecord[];
  zones: DeliveryZone[];
  mapsApiKey?: string;
  kitchenLat?: number;
  kitchenLng?: number;
  canManage: boolean;
  busy: boolean;
  lang: AdminLang;
  onClose: () => void;
  onRunAction: AdminActionRunner;
}

type ModalTab = 'profile' | 'history' | 'settlements';
type DatePreset = 'today' | 'yesterday' | 'last7' | 'all';
type ActivityFilter = 'all' | 'delivered' | 'issues' | 'dispatched' | 'settled';

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function actionBadgeClass(action: RiderActivityLog['action']): string {
  switch (action) {
    case 'delivered':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'returned':
    case 'unreachable':
    case 'cancelled':
      return 'bg-red-50 text-red-800 border-red-200';
    case 'settled':
      return 'bg-indigo-50 text-indigo-800 border-indigo-200';
    default:
      return 'bg-amber-50 text-amber-900 border-amber-200';
  }
}

export default function RiderProfileModal({
  rider,
  orders,
  activityLogs,
  settlements,
  zones,
  mapsApiKey = '',
  kitchenLat = 22.8022,
  kitchenLng = 89.5339,
  canManage,
  busy,
  lang,
  onClose,
  onRunAction,
}: RiderProfileModalProps) {
  const [tab, setTab] = useState<ModalTab>('profile');
  const [datePreset, setDatePreset] = useState<DatePreset>('today');
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');
  const [search, setSearch] = useState('');
  const [sevenDaysAgoMs] = useState<number>(() => Date.now() - 7 * 86_400_000);

  // Editable Profile & Pay Rate Form
  const [name, setName] = useState(rider?.name || '');
  const [phone, setPhone] = useState(rider?.phone || '');
  const [username, setUsername] = useState(rider?.username || '');
  const [password, setPassword] = useState('');
  const [commissionPerDelivery, setCommissionPerDelivery] = useState(
    String(rider?.commissionPerDelivery ?? 20)
  );
  const [shiftBonus, setShiftBonus] = useState(String(rider?.shiftBonus ?? 80));
  const [assignedZoneCodes, setAssignedZoneCodes] = useState<string[]>(
    rider?.assignedZoneCodes || []
  );
  const [active, setActive] = useState<boolean>(rider?.active ?? true);

  // Settlement Proof Form
  const [paymentMethod, setPaymentMethod] = useState<SettlementPaymentMethod>('cash');
  const [paymentTrxId, setPaymentTrxId] = useState('');
  const [paymentNote, setPaymentNote] = useState('');

  useEffect(() => {
    if (!rider) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rider, onClose]);

  const todayStr = getLocalDateStr(0);
  const yesterdayStr = getLocalDateStr(1);

  const riderOrders = useMemo(
    () => (rider ? orders.filter((o) => o.assignedRiderId === rider.id) : []),
    [orders, rider]
  );

  const lifetimeStats = useMemo(() => {
    const delivered = riderOrders.filter((o) => o.orderStatus === 'delivered');
    const returned = riderOrders.filter(
      (o) => o.orderStatus === 'returned' || o.orderStatus === 'unreachable'
    );
    const activeStops = riderOrders.filter(
      (o) => o.orderStatus === 'out_for_delivery' || o.orderStatus === 'packed'
    );
    const grossCod = delivered.reduce((s, o) => s + (o.cashCollectedByRider ?? o.codDue), 0);
    const rate = rider?.commissionPerDelivery ?? 20;
    const bonus = rider?.shiftBonus ?? 0;
    const activeDates = new Set(delivered.map((o) => getLocalDateStr(o.placedAt)).filter(Boolean));
    const totalEarned = delivered.length * rate + activeDates.size * bonus;
    const netHandover = Math.max(0, grossCod - totalEarned);
    const payableToRider = Math.max(0, totalEarned - grossCod);
    return {
      deliveredCount: delivered.length,
      returnedCount: returned.length,
      activeCount: activeStops.length,
      grossCod,
      totalEarned,
      netHandover,
      payableToRider,
    };
  }, [riderOrders, rider]);

  const filteredLogs = useMemo(() => {
    if (!rider) return [];
    const q = search.trim().toLowerCase();
    return activityLogs
      .filter((log) => log.riderId === rider.id)
      .filter((log) => {
        const dStr = getLocalDateStr(log.createdAt);
        if (datePreset === 'today' && dStr !== todayStr) return false;
        if (datePreset === 'yesterday' && dStr !== yesterdayStr) return false;
        if (datePreset === 'last7' && new Date(log.createdAt).getTime() < sevenDaysAgoMs) {
          return false;
        }
        if (activityFilter === 'delivered' && log.action !== 'delivered') return false;
        if (
          activityFilter === 'issues' &&
          !['returned', 'unreachable', 'cancelled'].includes(log.action)
        ) {
          return false;
        }
        if (
          activityFilter === 'dispatched' &&
          !['assigned', 'out_for_delivery'].includes(log.action)
        ) {
          return false;
        }
        if (activityFilter === 'settled' && log.action !== 'settled') return false;
        if (q) {
          const hay = [
            log.boxToken,
            log.customerName,
            log.customerPhone,
            log.zoneName,
            log.messAddress,
            log.reason,
            log.note,
            log.paymentTrxId,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [rider, activityLogs, datePreset, todayStr, yesterdayStr, sevenDaysAgoMs, activityFilter, search]);

  const riderSettlements = useMemo(() => {
    if (!rider) return [];
    return settlements
      .filter((s) => s.riderId === rider.id)
      .sort((a, b) => new Date(b.settledAt).getTime() - new Date(a.settledAt).getTime());
  }, [rider, settlements]);

  if (!rider) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await onRunAction(
      'upsert_rider',
      {
        id: rider.id,
        name: name.trim(),
        phone: phone.trim(),
        username: username.trim().toLowerCase(),
        password: password.trim() || undefined,
        commissionPerDelivery: Number(commissionPerDelivery) || 0,
        shiftBonus: Number(shiftBonus) || 0,
        assignedZoneCodes: assignedZoneCodes.length > 0 ? assignedZoneCodes : ['H'],
        active,
      },
      lang === 'bn' ? 'রাইডার প্রোফাইল ও রেট আপডেট হয়েছে।' : `Updated ${name.trim()} profile & pay rate.`
    );
    setPassword('');
  };

  const handleSettleShift = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onRunAction(
      'settle_rider_shift',
      {
        riderId: rider.id,
        date: todayStr,
        paymentMethod,
        paymentTrxId: paymentTrxId.trim().toUpperCase() || undefined,
        paymentNote: paymentNote.trim() || undefined,
      },
      `Settled shift for ${rider.name} via ${paymentMethod.toUpperCase()}.`
    );
    if (ok) {
      setPaymentTrxId('');
      setPaymentNote('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
      />

      <div className="relative z-10 w-full sm:max-w-2xl max-h-[92vh] bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-white space-y-3 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Truck className="w-4 h-4 text-amber-700 shrink-0" />
                <h2 className="text-base font-bold text-slate-900 truncate">{rider.name}</h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    rider.active
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-slate-100 text-slate-500 border border-slate-200'
                  }`}
                >
                  {rider.active ? 'Active' : 'Inactive'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                    rider.liveLocation?.sharing
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <Radio className="w-2.5 h-2.5" />
                  <span>{rider.liveLocation?.sharing ? 'GPS Live' : 'GPS Off'}</span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <CopyableText
                  text={rider.phone}
                  className="font-mono text-xs text-slate-800 bg-slate-100 px-2 py-0.5 rounded-md"
                />
                <span className="font-mono">@{rider.username}</span>
                <span>· Zones {rider.assignedZoneCodes.join(', ')}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close rider profile"
              className="w-9 h-9 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Summary KPIs */}
          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="p-2 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="text-[10px] text-slate-500">Delivered</div>
              <div className="text-sm font-bold font-mono text-emerald-800">
                {lifetimeStats.deliveredCount}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="text-[10px] text-slate-500">Returned</div>
              <div className="text-sm font-bold font-mono text-red-700">
                {lifetimeStats.returnedCount}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="text-[10px] text-slate-500">Rate / Stop</div>
              <div className="text-sm font-bold font-mono text-slate-900">
                {formatTaka(rider.commissionPerDelivery)}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="text-[10px] text-slate-500">Earned</div>
              <div className="text-sm font-bold font-mono text-amber-800">
                {formatTaka(lifetimeStats.totalEarned)}
              </div>
            </div>
          </div>

          {/* 3-Tab Switcher */}
          <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl">
            {(
              [
                { id: 'profile', label: lang === 'bn' ? 'প্রোফাইল ও রেট' : 'Profile & Rate', icon: Settings2 },
                { id: 'history', label: lang === 'bn' ? 'অ্যাক্টিভিটি লগ' : 'Activity History', icon: History },
                { id: 'settlements', label: lang === 'bn' ? 'সেটেলমেন্ট প্রুফ' : 'Settlements', icon: Wallet },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const isActive = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* TAB 1: LIVE GPS LOCATION + PROFILE & PER-DELIVERY PAY RATE */}
          {tab === 'profile' && (
            <div className="space-y-4">
              {/* Focused Rider Live GPS Map */}
              <div className="p-3.5 rounded-2xl bg-slate-50/70 border border-slate-200 space-y-2.5">
                <div className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                  <span>
                    {lang === 'bn'
                      ? 'রাইডারের লাইভ GPS লোকেশন'
                      : 'Rider Live GPS Location & Active Stops'}
                  </span>
                </div>
                <AdminFleetMap
                  mapsApiKey={mapsApiKey}
                  kitchenLat={kitchenLat}
                  kitchenLng={kitchenLng}
                  riders={[rider]}
                  orders={orders}
                  focusRiderId={rider.id}
                  heightClass="h-[210px]"
                  lang={lang}
                />
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!canManage}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    disabled={!canManage}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Username *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!canManage}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Reset Password (Optional)
                  </label>
                  <input
                    type="password"
                    minLength={8}
                    disabled={!canManage}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 8 chars, letters + numbers"
                    autoComplete="new-password"
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    {lang === 'bn'
                      ? 'ফাঁকা রাখলে আগের পাসওয়ার্ডই থাকবে। নতুন দিলে কমপক্ষে ৮ অক্ষর (অক্ষর + সংখ্যা) দিন।'
                      : 'Leave blank to keep current. Resets invalidate active rider sessions (8+ chars, letters & numbers).'}
                  </p>
                </div>
              </div>

              {/* Per-Delivery Commission & Bonus */}
              <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-3">
                <div className="text-xs font-bold text-amber-950">
                  Custom Rider Pay Rate (Per Delivery & Shift Bonus)
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-amber-950 mb-1">
                      Commission / Delivery (৳)
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={!canManage}
                      value={commissionPerDelivery}
                      onChange={(e) => setCommissionPerDelivery(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono font-bold bg-white border border-amber-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-amber-950 mb-1">
                      Shift Bonus (৳)
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={!canManage}
                      value={shiftBonus}
                      onChange={(e) => setShiftBonus(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono font-bold bg-white border border-amber-200 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {/* Assigned Zones */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Assigned Zones</label>
                <div className="flex flex-wrap gap-1.5">
                  {zones.map((z) => {
                    const selected = assignedZoneCodes.includes(z.code);
                    return (
                      <button
                        key={z.id}
                        type="button"
                        disabled={!canManage}
                        onClick={() =>
                          setAssignedZoneCodes((prev) =>
                            prev.includes(z.code)
                              ? prev.filter((c) => c !== z.code)
                              : [...prev, z.code]
                          )
                        }
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                          selected
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        Zone {z.code} ({z.name})
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <span>Rider Account Active (Can Sign In & Receive Dispatch)</span>
                <input
                  type="checkbox"
                  disabled={!canManage}
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="w-4 h-4 accent-emerald-700"
                />
              </label>

              {canManage && (
                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    <span>{busy ? 'Saving…' : 'Save Rider Profile & Rate'}</span>
                  </button>
                </div>
              )}
              </form>
            </div>
          )}

          {/* TAB 2: PERMANENT ACTIVITY HISTORY (Default: Today) */}
          {tab === 'history' && (
            <div className="space-y-3">
              {/* Date Preset Bar (Default: Today) */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'today', label: 'Today' },
                    { id: 'yesterday', label: 'Yesterday' },
                    { id: 'last7', label: 'Last 7 Days' },
                    { id: 'all', label: 'All Time' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setDatePreset(p.id)}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                      datePreset === p.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {/* Action Filter + Search */}
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search token, customer, zone, reason, TrxID…"
                    className="w-full min-h-[40px] pl-8 pr-3 py-1.5 text-base sm:text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <select
                  value={activityFilter}
                  onChange={(e) => setActivityFilter(e.target.value as ActivityFilter)}
                  className="min-h-[40px] px-3 py-1.5 text-base sm:text-xs border border-slate-200 rounded-xl bg-white"
                >
                  <option value="all">All Actions</option>
                  <option value="delivered">Delivered Only</option>
                  <option value="issues">Returns / Issues / Cancelled</option>
                  <option value="dispatched">Assigned / Dispatched</option>
                  <option value="settled">Settlements</option>
                </select>
              </div>

              {filteredLogs.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-2xl">
                  No activity logs found for this rider in the selected date range.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-1.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${actionBadgeClass(
                              log.action
                            )}`}
                          >
                            {log.action.replace(/_/g, ' ')}
                          </span>
                          {log.boxToken && (
                            <CopyableText
                              text={log.boxToken}
                              className="font-mono font-bold text-slate-900 bg-white border border-slate-200 px-1.5 py-0.5 rounded"
                            />
                          )}
                          {log.customerName && (
                            <span className="font-semibold text-slate-800">{log.customerName}</span>
                          )}
                          {log.customerPhone && (
                            <CopyableText
                              text={log.customerPhone}
                              className="font-mono text-[11px] text-slate-600"
                            />
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400">
                          {formatTimestamp(log.createdAt)}
                        </span>
                      </div>

                      {(log.zoneName || log.messAddress) && (
                        <div className="text-[11px] text-slate-600 flex items-center gap-1">
                          <MapPin className="w-3 h-3 shrink-0 text-slate-400" />
                          <span>
                            {[log.zoneName, log.messAddress].filter(Boolean).join(' · ')}
                          </span>
                        </div>
                      )}

                      {(log.reason || log.note) && (
                        <div className="p-2 rounded-lg bg-red-50 border border-red-200/80 text-[11px] text-red-900">
                          {log.reason && <div className="font-bold">Reason: {log.reason}</div>}
                          {log.note && <div>Note: {log.note}</div>}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-600">
                        {typeof log.codCollected === 'number' && (
                          <span>COD: {formatTaka(log.codCollected)}</span>
                        )}
                        {typeof log.earningsImpact === 'number' && log.earningsImpact > 0 && (
                          <span className="text-emerald-700 font-semibold">
                            Pay: +{formatTaka(log.earningsImpact)}
                          </span>
                        )}
                        {log.paymentMethod && (
                          <span className="uppercase font-bold text-indigo-700">
                            Method: {log.paymentMethod}
                          </span>
                        )}
                        {log.paymentTrxId && (
                          <CopyableText
                            text={log.paymentTrxId}
                            className="font-mono text-[11px] text-indigo-900 bg-indigo-50 px-1.5 py-0.5 rounded"
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: SETTLEMENTS & PAYMENT PROOF */}
          {tab === 'settlements' && (
            <div className="space-y-4">
              {/* Inline Settle Shift Form with Proof */}
              {canManage && (
                <form
                  onSubmit={handleSettleShift}
                  className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-emerald-950">
                      Settle Rider Shift with Payment Proof
                    </div>
                    <div className="text-[11px] font-mono text-emerald-900">
                      COD {formatTaka(lifetimeStats.grossCod)} · Pay{' '}
                      {formatTaka(lifetimeStats.totalEarned)} ·{' '}
                      {lifetimeStats.payableToRider > 0 ? (
                        <strong className="text-indigo-800">
                          Pay to Rider {formatTaka(lifetimeStats.payableToRider)}
                        </strong>
                      ) : (
                        <>
                          Net <strong>{formatTaka(lifetimeStats.netHandover)}</strong>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-emerald-950 mb-1">
                        Payment Method *
                      </label>
                      <select
                        value={paymentMethod}
                        onChange={(e) =>
                          setPaymentMethod(e.target.value as SettlementPaymentMethod)
                        }
                        className="w-full min-h-[42px] px-3 py-1.5 text-base sm:text-xs border border-emerald-200 rounded-xl bg-white"
                      >
                        <option value="cash">Cash Handover</option>
                        <option value="bkash">bKash</option>
                        <option value="nagad">Nagad</option>
                        <option value="rocket">Rocket</option>
                        <option value="bank">Bank Transfer</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-emerald-950 mb-1">
                        TrxID / Receipt Reference {paymentMethod !== 'cash' ? '*' : '(Optional)'}
                      </label>
                      <input
                        type="text"
                        required={paymentMethod !== 'cash'}
                        value={paymentTrxId}
                        onChange={(e) => setPaymentTrxId(e.target.value)}
                        placeholder={
                          paymentMethod === 'cash' ? 'e.g. CASH-SHIFT-01' : 'e.g. BK9X4T22LM'
                        }
                        className="w-full min-h-[42px] px-3 py-1.5 text-base sm:text-xs font-mono uppercase border border-emerald-200 rounded-xl bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-emerald-950 mb-1">
                        Settlement Note
                      </label>
                      <input
                        type="text"
                        value={paymentNote}
                        onChange={(e) => setPaymentNote(e.target.value)}
                        placeholder="e.g. Verified lunch shift cash + paid rider commission"
                        className="w-full min-h-[42px] px-3 py-1.5 text-base sm:text-xs border border-emerald-200 rounded-xl bg-white"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={busy || lifetimeStats.deliveredCount === 0}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Confirm Settlement & Save Proof</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Permanent Settlement History */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Saved Settlement Proofs ({riderSettlements.length})
                </div>
                {riderSettlements.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-2xl">
                    No settlement history recorded yet for this rider.
                  </p>
                ) : (
                  riderSettlements.map((s) => (
                    <div
                      key={s.id}
                      className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          {s.date} · {s.deliveredCount} deliveries
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {formatTimestamp(s.settledAt)} by {s.settledBy}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 font-mono text-[11px] bg-slate-50 rounded-lg p-2">
                        <div>
                          <span className="text-slate-500 block font-sans text-[10px]">COD</span>
                          <strong>{formatTaka(s.codCollected)}</strong>
                        </div>
                        <div>
                          <span className="text-slate-500 block font-sans text-[10px]">Rider Pay</span>
                          <strong className="text-amber-800">{formatTaka(s.riderEarnings)}</strong>
                        </div>
                        <div>
                          <span className="text-slate-500 block font-sans text-[10px]">Handover</span>
                          <strong className="text-emerald-800">
                            {formatTaka(s.netCashHandedOver)}
                          </strong>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-800 font-bold uppercase">
                          {s.paymentMethod || 'cash'}
                        </span>
                        {s.paymentTrxId && (
                          <CopyableText
                            text={s.paymentTrxId}
                            className="font-mono text-[11px] text-slate-800 bg-slate-100 px-2 py-0.5 rounded-md"
                          />
                        )}
                        {s.paymentNote && <span className="text-slate-600">{s.paymentNote}</span>}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
