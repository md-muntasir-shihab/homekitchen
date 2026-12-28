'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Calendar,
  CheckCircle2,
  Download,
  Edit3,
  History,
  MapPin,
  Plus,
  Printer,
  Radio,
  Receipt,
  Save,
  Search,
  Trash2,
  TrendingUp,
  Truck,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { ADMIN_COPY, getLocalDateStr } from '@/lib/admin-i18n';
import { formatTaka } from '@/lib/numerals';
import type { ExpenseCategory, SettlementPaymentMethod } from '@/lib/types';
import CopyableText from '@/components/ui/CopyableText';
import AdminFleetMap from '@/components/maps/AdminFleetMap';
import type { AdminActionRunner, AdminLang, AdminStatePayload } from './types';

interface DailyAccountsTabProps {
  state: AdminStatePayload;
  mapsApiKey?: string;
  canManage: boolean;
  busy: boolean;
  lang: AdminLang;
  onRunAction: AdminActionRunner;
  onOpenRiderProfile?: (riderId: string) => void;
}

type DatePreset = 'today' | 'yesterday' | 'last7' | 'all' | 'custom';
type LedgerSort = 'newest' | 'amount_desc' | 'cod_desc';
type RiderSort =
  | 'deliveries_desc'
  | 'earnings_desc'
  | 'handover_desc'
  | 'returns_desc'
  | 'rate_desc'
  | 'name_asc';
type DishSort = 'profit_desc' | 'revenue_desc' | 'qty_desc' | 'margin_desc' | 'name_asc';

export default function DailyAccountsTab({
  state,
  mapsApiKey = '',
  canManage,
  busy,
  lang,
  onRunAction,
  onOpenRiderProfile,
}: DailyAccountsTabProps) {
  const t = ADMIN_COPY[lang];
  const todayStr = getLocalDateStr(0);
  const yesterdayStr = getLocalDateStr(1);

  const [datePreset, setDatePreset] = useState<DatePreset>('today');
  const [customDate, setCustomDate] = useState<string>(todayStr);
  const [ledgerSort, setLedgerSort] = useState<LedgerSort>('newest');
  const [expenseSort, setExpenseSort] = useState<'newest' | 'amount_desc'>('newest');
  const [riderSort, setRiderSort] = useState<RiderSort>('deliveries_desc');
  const [riderSearch, setRiderSearch] = useState('');

  // Settlement Proof Modal State
  const [settleTarget, setSettleTarget] = useState<{
    riderId: string;
    riderName: string;
    deliveredCount: number;
    grossCod: number;
    earnings: number;
    netHandover: number;
    payableToRider: number;
  } | null>(null);
  const [settleMethod, setSettleMethod] = useState<SettlementPaymentMethod>('cash');
  const [settleTrxId, setSettleTrxId] = useState('');
  const [settleNote, setSettleNote] = useState('');

  // Add Expense State
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('bazaar');
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expNotes, setExpNotes] = useState('');

  // Add Rider Modal State
  const [showRiderModal, setShowRiderModal] = useState(false);
  const [riderName, setRiderName] = useState('');
  const [riderPhone, setRiderPhone] = useState('');
  const [riderUsername, setRiderUsername] = useState('');
  const [riderPassword, setRiderPassword] = useState('');
  const [riderComm, setRiderComm] = useState('20');
  const [riderBonus, setRiderBonus] = useState('80');
  const [riderZones, setRiderZones] = useState<string[]>(['H', 'I']);

  const [sevenDaysAgoMs] = useState<number>(() => Date.now() - 7 * 86_400_000);

  const matchesDate = (isoOrDate: string) => {
    const dStr = isoOrDate.length === 10 ? isoOrDate : getLocalDateStr(isoOrDate);
    if (datePreset === 'today') return dStr === todayStr;
    if (datePreset === 'yesterday') return dStr === yesterdayStr;
    if (datePreset === 'last7') return new Date(isoOrDate).getTime() >= sevenDaysAgoMs;
    if (datePreset === 'custom') return !customDate || dStr === customDate;
    return true;
  };

  const filteredOrders = useMemo(() => {
    const list = state.orders.filter((o) => matchesDate(o.placedAt));
    return [...list].sort((a, b) => {
      if (ledgerSort === 'amount_desc') return b.totalAmount - a.totalAmount;
      if (ledgerSort === 'cod_desc') return b.codDue - a.codDue;
      return new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.orders, datePreset, customDate, ledgerSort]);

  const filteredExpenses = useMemo(() => {
    const list = state.expenses.filter((e) => matchesDate(e.date));
    return [...list].sort((a, b) => {
      if (expenseSort === 'amount_desc') return b.amount - a.amount;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.expenses, datePreset, customDate, expenseSort]);

  const filteredSettlements = useMemo(() => {
    return state.riderSettlements
      .filter((s) => matchesDate(s.date))
      .sort((a, b) => new Date(b.settledAt).getTime() - new Date(a.settledAt).getTime());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.riderSettlements, datePreset, customDate]);

  // Audited & Reconciled Accounting Engine
  const finance = useMemo(() => {
    const deliveredOrders = filteredOrders.filter((o) => o.orderStatus === 'delivered');
    const pipelineOrders = filteredOrders.filter((o) =>
      ['pending', 'approved', 'packed', 'out_for_delivery'].includes(o.orderStatus)
    );
    const failedOrders = filteredOrders.filter((o) =>
      ['returned', 'unreachable', 'cancelled', 'rejected'].includes(o.orderStatus)
    );
    const activeOrders = [...deliveredOrders, ...pipelineOrders];

    // Realized revenue strictly from delivered orders (never inflated by returned/cancelled/pending)
    const deliveredRevenue = deliveredOrders.reduce((s, o) => s + o.totalAmount, 0);
    const pipelineRevenue = pipelineOrders.reduce((s, o) => s + o.totalAmount, 0);
    const failedOrdersValue = failedOrders.reduce((s, o) => s + o.totalAmount, 0);

    const foodSubtotal = deliveredOrders.reduce((s, o) => s + o.subtotal, 0);
    const totalDiscounts = deliveredOrders.reduce((s, o) => s + (o.discountAmount || 0), 0);
    const packagingRevenue = deliveredOrders.reduce((s, o) => s + o.packagingFee, 0);
    const deliveryRevenue = deliveredOrders.reduce((s, o) => s + o.deliveryFee, 0);

    // MFS verified advances separated cleanly by order lifecycle
    const mfsVerifiedActiveOrders = activeOrders.filter((o) => o.paymentStatus === 'verified');
    const mfsCollected = mfsVerifiedActiveOrders.reduce((s, o) => s + o.advancePaid, 0);
    const mfsBkash = mfsVerifiedActiveOrders
      .filter((o) => o.mfsProvider === 'bkash')
      .reduce((s, o) => s + o.advancePaid, 0);
    const mfsNagad = mfsVerifiedActiveOrders
      .filter((o) => o.mfsProvider === 'nagad')
      .reduce((s, o) => s + o.advancePaid, 0);
    const mfsRocket = mfsVerifiedActiveOrders
      .filter((o) => o.mfsProvider === 'rocket')
      .reduce((s, o) => s + o.advancePaid, 0);
    const mfsPending = activeOrders
      .filter((o) => o.paymentStatus === 'pending_verify')
      .reduce((s, o) => s + o.advancePaid, 0);
    const mfsPendingDelivered = deliveredOrders
      .filter((o) => o.paymentStatus === 'pending_verify')
      .reduce((s, o) => s + o.advancePaid, 0);
    const mfsVerifiedFailedUnrefunded = failedOrders
      .filter((o) => o.paymentStatus === 'verified' && o.refundStatus !== 'refunded')
      .reduce((s, o) => s + o.advancePaid, 0);

    // Cash COD strictly from delivered orders vs still-pending pipeline orders
    const codCollected = deliveredOrders.reduce((s, o) => {
      const expectedCod = o.paymentStatus === 'flagged_fake' ? o.totalAmount : o.codDue;
      return s + (o.cashCollectedByRider ?? expectedCod);
    }, 0);
    const codShortfall = deliveredOrders.reduce((s, o) => {
      const expectedCod = o.paymentStatus === 'flagged_fake' ? o.totalAmount : o.codDue;
      const collected = o.cashCollectedByRider ?? expectedCod;
      return s + Math.max(0, expectedCod - collected);
    }, 0);
    const codOverCollected = deliveredOrders.reduce((s, o) => {
      const expectedCod = o.paymentStatus === 'flagged_fake' ? o.totalAmount : o.codDue;
      const collected = o.cashCollectedByRider ?? expectedCod;
      return s + Math.max(0, collected - expectedCod);
    }, 0);
    const codOutstanding = pipelineOrders.reduce((s, o) => {
      const expectedCod = o.paymentStatus === 'flagged_fake' ? o.totalAmount : o.codDue;
      return s + expectedCod;
    }, 0);

    const refundsDue = filteredOrders
      .filter((o) => o.refundStatus === 'refund_due' && o.paymentStatus !== 'flagged_fake')
      .reduce((s, o) => s + o.advancePaid, 0);
    const refundsPaid = filteredOrders
      .filter((o) => o.refundStatus === 'refunded' && o.paymentStatus !== 'flagged_fake')
      .reduce((s, o) => s + o.advancePaid, 0);

    const expenseByCat: Record<ExpenseCategory, number> = {
      bazaar: 0,
      packaging: 0,
      gas: 0,
      rider: 0,
      other: 0,
    };
    for (const e of filteredExpenses) {
      expenseByCat[e.category] = (expenseByCat[e.category] || 0) + e.amount;
    }
    const operatingExpenses =
      expenseByCat.bazaar + expenseByCat.packaging + expenseByCat.gas + expenseByCat.other;
    const manualRiderExtras = expenseByCat.rider;
    const totalExpenses = operatingExpenses + manualRiderExtras;

    const riderSummaries = state.riders.map((rider) => {
      const delivered = deliveredOrders.filter((o) => o.assignedRiderId === rider.id);
      const outNow = pipelineOrders.filter(
        (o) => o.assignedRiderId === rider.id && o.orderStatus === 'out_for_delivery'
      );
      const returned = failedOrders.filter(
        (o) =>
          o.assignedRiderId === rider.id &&
          (o.orderStatus === 'returned' || o.orderStatus === 'unreachable')
      );
      const grossCod = delivered.reduce((s, o) => {
        const expectedCod = o.paymentStatus === 'flagged_fake' ? o.totalAmount : o.codDue;
        return s + (o.cashCollectedByRider ?? expectedCod);
      }, 0);
      const pendingCod = outNow.reduce((s, o) => {
        const expectedCod = o.paymentStatus === 'flagged_fake' ? o.totalAmount : o.codDue;
        return s + expectedCod;
      }, 0);
      const activeDates = new Set(delivered.map((o) => getLocalDateStr(o.placedAt)).filter(Boolean));
      const earnings =
        delivered.length * rider.commissionPerDelivery +
        activeDates.size * rider.shiftBonus;
      const netHandover = Math.max(0, grossCod - earnings);
      const payableToRider = Math.max(0, earnings - grossCod);

      const riderRangeSettlements = filteredSettlements.filter((s) => s.riderId === rider.id);
      const settledHandover = riderRangeSettlements.reduce(
        (sum, s) => sum + s.netCashHandedOver,
        0
      );
      const settledPayable = riderRangeSettlements.reduce(
        (sum, s) => sum + (s.netPayableToRider ?? 0),
        0
      );
      const remainingHandover = Math.max(0, netHandover - settledHandover);
      const remainingPayableToRider = Math.max(0, payableToRider - settledPayable);

      return {
        rider,
        deliveredCount: delivered.length,
        outCount: outNow.length,
        returnedCount: returned.length,
        grossCod,
        pendingCod,
        earnings,
        netHandover,
        payableToRider,
        settledHandover,
        settledPayable,
        remainingHandover,
        remainingPayableToRider,
      };
    });

    const totalRiderEarnings = riderSummaries.reduce((s, r) => s + r.earnings, 0);
    const totalCollectedCashAndMfs = mfsCollected + mfsVerifiedFailedUnrefunded + codCollected;
    // P&L excludes cancelled/returned orders whose revenue isn't recognized (so no double-deduction of refunds)
    // and accounts explicitly for any COD shortfall or over-collection on delivered orders.
    const realizedNetProfit =
      deliveredRevenue -
      operatingExpenses -
      manualRiderExtras -
      totalRiderEarnings -
      codShortfall +
      codOverCollected;
    // Actual cash + MFS wallet balance: unrefunded verified MFS on failed orders stays in wallet until refunded.
    const netCashBalance =
      totalCollectedCashAndMfs -
      operatingExpenses -
      manualRiderExtras -
      totalRiderEarnings;

    return {
      deliveredCount: deliveredOrders.length,
      pipelineCount: pipelineOrders.length,
      failedCount: failedOrders.length,
      deliveredRevenue,
      pipelineRevenue,
      failedOrdersValue,
      foodSubtotal,
      totalDiscounts,
      packagingRevenue,
      deliveryRevenue,
      mfsCollected,
      mfsBkash,
      mfsNagad,
      mfsRocket,
      mfsPending,
      mfsPendingDelivered,
      mfsVerifiedFailedUnrefunded,
      codCollected,
      codShortfall,
      codOverCollected,
      codOutstanding,
      refundsDue,
      refundsPaid,
      operatingExpenses,
      manualRiderExtras,
      totalExpenses,
      expenseByCat,
      riderSummaries,
      totalRiderEarnings,
      totalCollectedCashAndMfs,
      netCashBalance,
      realizedNetProfit,
    };
  }, [filteredOrders, filteredExpenses, filteredSettlements, state.riders]);

  const [dishSort, setDishSort] = useState<DishSort>('revenue_desc');
  const [editingCostId, setEditingCostId] = useState<string | null>(null);
  const [editingCostValue, setEditingCostValue] = useState('');

  const dishBreakdown = useMemo(() => {
    const delivered = filteredOrders.filter((o) => o.orderStatus === 'delivered');
    const menuMap = new Map(state.menuItems.map((m) => [m.id, m]));
    const rowsMap = new Map<
      string,
      {
        menuItemId: string;
        nameEn: string;
        nameBn: string;
        qtySold: number;
        revenue: number;
        unitCost?: number;
        hasMenuItem: boolean;
      }
    >();

    for (const order of delivered) {
      for (const line of order.items) {
        const effQty = (Number(line.pieces) || 0) * (Number(line.quantity) || 1);
        const menuDish = menuMap.get(line.menuItemId);
        const existing = rowsMap.get(line.menuItemId);
        if (existing) {
          existing.qtySold += effQty;
          existing.revenue += line.lineTotal;
        } else {
          rowsMap.set(line.menuItemId, {
            menuItemId: line.menuItemId,
            nameEn: menuDish?.nameEn || line.menuItemNameEn,
            nameBn: menuDish?.nameBn || line.menuItemNameBn,
            qtySold: effQty,
            revenue: line.lineTotal,
            unitCost:
              menuDish?.unitCost !== undefined && Number.isFinite(menuDish.unitCost)
                ? menuDish.unitCost
                : undefined,
            hasMenuItem: Boolean(menuDish),
          });
        }
      }
    }

    const rows = Array.from(rowsMap.values()).map((r) => {
      const avgSellingPrice = r.qtySold > 0 ? Math.round(r.revenue / r.qtySold) : 0;
      const totalCost = r.unitCost !== undefined ? Math.round(r.qtySold * r.unitCost) : undefined;
      const grossProfit = totalCost !== undefined ? r.revenue - totalCost : undefined;
      const marginPercent =
        grossProfit !== undefined && r.revenue > 0
          ? Math.round((grossProfit / r.revenue) * 100)
          : undefined;
      return {
        ...r,
        avgSellingPrice,
        totalCost,
        grossProfit,
        marginPercent,
      };
    });

    rows.sort((a, b) => {
      switch (dishSort) {
        case 'profit_desc':
          return (b.grossProfit ?? -Infinity) - (a.grossProfit ?? -Infinity);
        case 'qty_desc':
          return b.qtySold - a.qtySold;
        case 'margin_desc':
          return (b.marginPercent ?? -Infinity) - (a.marginPercent ?? -Infinity);
        case 'name_asc':
          return a.nameEn.localeCompare(b.nameEn);
        case 'revenue_desc':
        default:
          return b.revenue - a.revenue;
      }
    });

    const configuredRows = rows.filter((r) => r.totalCost !== undefined);
    const configuredRevenue = configuredRows.reduce((s, r) => s + r.revenue, 0);
    const configuredCostTotal = configuredRows.reduce((s, r) => s + (r.totalCost || 0), 0);
    const knownGrossProfit = configuredRevenue - configuredCostTotal;
    const blendedMarginPercent =
      configuredRevenue > 0 ? Math.round((knownGrossProfit / configuredRevenue) * 100) : null;
    const missingCostCount = rows.filter((r) => r.unitCost === undefined).length;

    return {
      rows,
      configuredCostTotal,
      knownGrossProfit,
      blendedMarginPercent,
      missingCostCount,
    };
  }, [filteredOrders, state.menuItems, dishSort]);

  const handleSaveInlineCost = async (menuItemId: string) => {
    const val = editingCostValue.trim();
    const numericCost = val === '' ? null : Math.max(0, Number(val));
    if (numericCost !== null && !Number.isFinite(numericCost)) return;
    const ok = await onRunAction(
      'update_menu_cost',
      { id: menuItemId, unitCost: numericCost },
      lang === 'bn' ? 'ডিশের কস্ট আপডেট হয়েছে।' : 'Dish unit cost updated.'
    );
    if (ok) {
      setEditingCostId(null);
      setEditingCostValue('');
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expTitle.trim() || !expAmount) return;
    const ok = await onRunAction(
      'add_expense',
      {
        category: expCategory,
        title: expTitle.trim(),
        amount: Number(expAmount),
        notes: expNotes.trim(),
        date: datePreset === 'custom' && customDate ? customDate : todayStr,
      },
      lang === 'bn' ? 'খরচ যোগ হয়েছে।' : 'Expense logged.'
    );
    if (ok) {
      setExpTitle('');
      setExpAmount('');
      setExpNotes('');
    }
  };

  const sortedRiderSummaries = useMemo(() => {
    const q = riderSearch.trim().toLowerCase();
    const list = finance.riderSummaries.filter((rs) => {
      if (!q) return true;
      return (
        rs.rider.name.toLowerCase().includes(q) ||
        rs.rider.phone.includes(q) ||
        rs.rider.username.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (riderSort === 'earnings_desc') return b.earnings - a.earnings;
      if (riderSort === 'handover_desc') return b.netHandover - a.netHandover;
      if (riderSort === 'returns_desc') return b.returnedCount - a.returnedCount;
      if (riderSort === 'rate_desc') {
        return b.rider.commissionPerDelivery - a.rider.commissionPerDelivery;
      }
      if (riderSort === 'name_asc') return a.rider.name.localeCompare(b.rider.name);
      return b.deliveredCount - a.deliveredCount;
    });
  }, [finance.riderSummaries, riderSearch, riderSort]);

  const handleConfirmSettleWithProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    const ok = await onRunAction(
      'settle_rider_shift',
      {
        riderId: settleTarget.riderId,
        date:
          datePreset === 'custom' && customDate
            ? customDate
            : datePreset === 'yesterday'
              ? yesterdayStr
              : todayStr,
        paymentMethod: settleMethod,
        paymentTrxId: settleTrxId.trim().toUpperCase() || undefined,
        paymentNote: settleNote.trim() || undefined,
      },
      `Settled shift for ${settleTarget.riderName} via ${settleMethod.toUpperCase()}.`
    );
    if (ok) {
      setSettleTarget(null);
      setSettleTrxId('');
      setSettleNote('');
    }
  };

  const handleAddRider = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onRunAction(
      'upsert_rider',
      {
        name: riderName.trim(),
        phone: riderPhone.trim(),
        username: riderUsername.trim().toLowerCase(),
        password: riderPassword.trim(),
        commissionPerDelivery: Number(riderComm) || 20,
        shiftBonus: Number(riderBonus) || 80,
        assignedZoneCodes: riderZones.length > 0 ? riderZones : ['H'],
      },
      lang === 'bn' ? 'রাইডার অ্যাকাউন্ট তৈরি হয়েছে।' : 'Rider account saved.'
    );
    if (ok) {
      setShowRiderModal(false);
      setRiderName('');
      setRiderPhone('');
      setRiderUsername('');
      setRiderPassword('');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Date',
      'Token',
      'Customer',
      'Phone',
      'Status',
      'Subtotal',
      'Packaging',
      'Delivery',
      'Total',
      'MFS Provider',
      'MFS Paid',
      'COD Due',
      'Rider',
    ];
    const rows = filteredOrders.map((o) => [
      getLocalDateStr(o.placedAt),
      o.boxToken,
      `"${o.customerName.replace(/"/g, '""')}"`,
      o.customerPhone,
      o.orderStatus,
      o.subtotal,
      o.packagingFee,
      o.deliveryFee,
      o.totalAmount,
      o.mfsProvider || '',
      o.advancePaid,
      o.codDue,
      `"${(o.assignedRiderName || '').replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ghoroa-accounts-${datePreset === 'custom' ? customDate : datePreset}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            {lang === 'bn' ? 'দৈনিক হিসাব ও রাইডার সেটেলমেন্ট' : 'Daily Accounts & Rider Settlement'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {lang === 'bn'
              ? 'সেলস, bKash/Nagad/Rocket ভাগ, ক্যাশ COD, দৈনিক বাজার খরচ, নিট লাভ এবং রাইডার হ্যান্ডওভার।'
              : 'Complete daily P&L: MFS channel split, cash COD collected & pending, expenses, rider handovers & settlement history.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.common.exportCsv}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{lang === 'bn' ? 'প্রিন্ট রিপোর্ট' : 'Print Report'}</span>
          </button>
        </div>
      </div>

      {/* Date Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2.5 print:hidden">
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
          <Calendar className="w-3.5 h-3.5 text-slate-400" />
          <input
            type="date"
            value={customDate}
            onChange={(e) => {
              setCustomDate(e.target.value);
              setDatePreset('custom');
            }}
            className="min-h-[38px] px-2.5 py-1 text-base sm:text-xs font-mono border border-slate-200 rounded-lg bg-white"
          />
        </div>
      </div>

      {/* Top Financial KPI Grid (Strictly Reconciled) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="text-[11px] font-medium text-slate-500">
            {lang === 'bn' ? 'ডেলিভার্ড সেলস (Realized)' : 'Delivered Revenue (Realized)'}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatTaka(finance.deliveredRevenue)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono">
            {finance.deliveredCount} delivered
            {finance.pipelineCount > 0
              ? ` · Pipeline: ${formatTaka(finance.pipelineRevenue)} (${finance.pipelineCount})`
              : ''}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="text-[11px] font-medium text-slate-500">
            {lang === 'bn' ? 'MFS ভেরিফাইড কালেকশন' : 'MFS Verified Collected'}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-800">
            {formatTaka(finance.mfsCollected)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono">
            bKash {formatTaka(finance.mfsBkash)} · Nagad {formatTaka(finance.mfsNagad)}
            {finance.mfsRocket > 0 ? ` · Rocket ${formatTaka(finance.mfsRocket)}` : ''}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="text-[11px] font-medium text-slate-500">
            {lang === 'bn' ? 'ক্যাশ COD (আদায় / বাকি)' : 'Cash COD (Collected / Out)'}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-900">
            {formatTaka(finance.codCollected)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono">
            Pending COD: {formatTaka(finance.codOutstanding)}
            {finance.mfsPending > 0 ? ` · Unverified MFS: ${formatTaka(finance.mfsPending)}` : ''}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="text-[11px] font-medium text-slate-500">
            {lang === 'bn' ? 'নিট লাভ (ডেলিভার্ড হিসাব)' : 'Realized Net Profit'}
          </div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums ${
              finance.realizedNetProfit >= 0 ? 'text-emerald-800' : 'text-red-700'
            }`}
          >
            {formatTaka(finance.realizedNetProfit)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono">
            OpEx {formatTaka(finance.operatingExpenses)} · Riders {formatTaka(finance.totalRiderEarnings)}
            {finance.manualRiderExtras > 0 ? ` (+${formatTaka(finance.manualRiderExtras)} extra)` : ''}
          </div>
        </div>
      </div>

      {/* Secondary Reconciliation Strip: Expenses, Cash Balance, Failed/Returned & Refunds */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-slate-700">
          <span className="font-sans font-semibold text-slate-900">
            {lang === 'bn' ? 'খরচ ও মিল:' : 'Reconciliation:'}
          </span>
          <span>Bazaar {formatTaka(finance.expenseByCat.bazaar)}</span>
          <span>· Pack {formatTaka(finance.expenseByCat.packaging)}</span>
          <span>· Gas {formatTaka(finance.expenseByCat.gas)}</span>
          <span>· Other {formatTaka(finance.expenseByCat.other)}</span>
          {finance.manualRiderExtras > 0 && (
            <span className="text-amber-800">
              · Rider Extra {formatTaka(finance.manualRiderExtras)}
            </span>
          )}
          {finance.totalDiscounts > 0 && (
            <span className="text-indigo-700 font-semibold">
              · {lang === 'bn' ? 'পূর্বের ছাড়:' : 'Past Discounts:'} -{formatTaka(finance.totalDiscounts)}
            </span>
          )}
          {finance.codShortfall > 0 && (
            <span className="text-red-700 font-semibold">
              · COD Shortfall: -{formatTaka(finance.codShortfall)}
            </span>
          )}
          {finance.codOverCollected > 0 && (
            <span className="text-emerald-700 font-semibold">
              · COD Extra: +{formatTaka(finance.codOverCollected)}
            </span>
          )}
          {finance.mfsVerifiedFailedUnrefunded > 0 && (
            <span className="text-amber-800 font-semibold">
              · Held Failed MFS: {formatTaka(finance.mfsVerifiedFailedUnrefunded)}
            </span>
          )}
          <span className="text-emerald-800 font-semibold">
            · Net Cash+MFS: {formatTaka(finance.netCashBalance)}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
          {finance.mfsPendingDelivered > 0 && (
            <span className="text-amber-800 font-semibold">
              Unverified MFS (Delivered): {formatTaka(finance.mfsPendingDelivered)}
            </span>
          )}
          {finance.failedCount > 0 && (
            <span className="text-red-700 font-semibold">
              Excluded ({finance.failedCount} returned/cancelled): {formatTaka(finance.failedOrdersValue)}
            </span>
          )}
          {(finance.refundsDue > 0 || finance.refundsPaid > 0) && (
            <span className="text-amber-900 font-semibold">
              Refunds Due: {formatTaka(finance.refundsDue)} · Paid: {formatTaka(finance.refundsPaid)}
            </span>
          )}
        </div>
      </div>

      {/* Live Rider Fleet GPS Map inside Accounts & Riders */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
              <MapPin className="w-4 h-4 text-emerald-700" />
              <span>
                {lang === 'bn' ? 'রাইডার লাইভ লোকেশন ম্যাপ (Fleet GPS)' : 'Live Rider Fleet GPS Map'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'bn'
                ? 'কোন রাইডার এখন কোথায় আছেন এবং ডেলিভারি স্টপগুলো লাইভ ম্যাপে দেখুন।'
                : 'Track all riders sharing live GPS alongside active out-for-delivery drop-off stops.'}
            </p>
          </div>
          <span className="text-xs font-mono font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
            {state.riders.filter((r) => r.liveLocation?.sharing).length} / {state.riders.length}{' '}
            Live GPS
          </span>
        </div>

        <AdminFleetMap
          mapsApiKey={mapsApiKey}
          kitchenLat={state.brand.baseLat}
          kitchenLng={state.brand.baseLng}
          riders={state.riders}
          orders={state.orders}
          lang={lang}
          onSelectRider={(riderId) => onOpenRiderProfile?.(riderId)}
        />
      </section>

      {/* Two-Column: Rider COD Settlement + Daily Expenses */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Rider Shift Settlement Cards with Sorting & 1-Click Profile */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
              <Truck className="w-4 h-4 text-amber-700" />
              <span>{lang === 'bn' ? 'রাইডার ম্যানেজমেন্ট ও COD' : 'Riders & COD Handover'}</span>
            </h2>
            {canManage && (
              <button
                type="button"
                onClick={() => setShowRiderModal(true)}
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1 cursor-pointer print:hidden"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'নতুন রাইডার' : 'Add Rider'}</span>
              </button>
            )}
          </div>

          {/* Rider Search & Sort Toolbar */}
          <div className="px-4 py-2.5 border-b border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row gap-2 print:hidden">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={riderSearch}
                onChange={(e) => setRiderSearch(e.target.value)}
                placeholder="Search rider name or phone…"
                className="w-full min-h-[36px] pl-8 pr-3 py-1 text-base sm:text-xs bg-white border border-slate-200 rounded-lg"
              />
            </div>
            <select
              value={riderSort}
              onChange={(e) => setRiderSort(e.target.value as RiderSort)}
              className="min-h-[36px] px-2.5 py-1 text-base sm:text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="deliveries_desc">Sort: Most Deliveries</option>
              <option value="earnings_desc">Sort: Highest Earnings</option>
              <option value="handover_desc">Sort: Highest Cash Due</option>
              <option value="returns_desc">Sort: Most Returns</option>
              <option value="rate_desc">Sort: Pay Rate / Stop</option>
              <option value="name_asc">Sort: Name A–Z</option>
            </select>
          </div>

          <div className="divide-y divide-slate-100">
            {sortedRiderSummaries.map((rs) => (
              <div key={rs.rider.id} className="p-4 sm:p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenRiderProfile?.(rs.rider.id)}
                        className="text-sm font-bold text-slate-900 hover:text-amber-800 hover:underline text-left cursor-pointer"
                      >
                        {rs.rider.name}
                      </button>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                          rs.rider.liveLocation?.sharing
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        <Radio className="w-2.5 h-2.5" />
                        <span>{rs.rider.liveLocation?.sharing ? 'GPS' : 'Off'}</span>
                      </span>
                      <span className="text-[10px] font-mono bg-amber-50 text-amber-900 border border-amber-200/80 px-1.5 py-0.5 rounded">
                        {formatTaka(rs.rider.commissionPerDelivery)}/del
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-500">
                      <CopyableText
                        text={rs.rider.phone}
                        className="font-mono text-[11px] text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded"
                      />
                      <span>@{rs.rider.username}</span>
                      <span>· Zones {rs.rider.assignedZoneCodes.join(', ')}</span>
                    </div>
                  </div>
                  <div className="text-right text-[11px] font-mono text-slate-600 shrink-0">
                    <div>{rs.deliveredCount} delivered</div>
                    {rs.outCount > 0 && (
                      <div className="text-amber-800 font-semibold">{rs.outCount} on route</div>
                    )}
                    {rs.returnedCount > 0 && (
                      <div className="text-red-700 font-semibold">{rs.returnedCount} returned</div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 border border-slate-200/70 rounded-xl p-3 font-mono tabular-nums">
                  <div>
                    <div className="text-[10px] font-sans text-slate-500">Gross COD</div>
                    <div className="font-bold text-slate-900">{formatTaka(rs.grossCod)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-slate-500">Rider Pay</div>
                    <div className="font-bold text-amber-800">-{formatTaka(rs.earnings)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-slate-500">
                      {rs.payableToRider > 0 ? 'Pay to Rider' : 'Net Handover'}
                    </div>
                    <div
                      className={`font-bold ${
                        rs.payableToRider > 0 ? 'text-indigo-700' : 'text-emerald-800'
                      }`}
                    >
                      {rs.payableToRider > 0
                        ? formatTaka(rs.payableToRider)
                        : formatTaka(rs.netHandover)}
                    </div>
                    {rs.settledHandover > 0 && (
                      <div className="text-[10px] font-sans text-slate-500">
                        Due: {formatTaka(rs.remainingHandover)}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500">
                    {rs.rider.shiftSettledAt
                      ? `Last settled: ${new Date(rs.rider.shiftSettledAt).toLocaleDateString('en-GB', {
                          day: '2-digit',
                          month: 'short',
                        })} (${formatTaka(rs.rider.lastSettledNetCash || 0)})`
                      : 'Not settled yet'}
                  </span>
                  <div className="flex items-center gap-1.5 print:hidden">
                    {onOpenRiderProfile && (
                      <button
                        type="button"
                        onClick={() => onOpenRiderProfile(rs.rider.id)}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5 text-amber-700" />
                        <span>{lang === 'bn' ? 'প্রোফাইল ও GPS' : 'Profile & GPS'}</span>
                      </button>
                    )}
                    {canManage && (
                      <button
                        type="button"
                        disabled={
                          busy ||
                          rs.deliveredCount === 0 ||
                          (rs.remainingHandover === 0 && rs.remainingPayableToRider === 0)
                        }
                        onClick={() => {
                          setSettleTarget({
                            riderId: rs.rider.id,
                            riderName: rs.rider.name,
                            deliveredCount: rs.deliveredCount,
                            grossCod: rs.grossCod,
                            earnings: rs.earnings,
                            netHandover: rs.remainingHandover,
                            payableToRider: rs.remainingPayableToRider,
                          });
                          setSettleMethod('cash');
                          setSettleTrxId('');
                          setSettleNote('');
                        }}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {rs.deliveredCount > 0 &&
                          rs.remainingHandover === 0 &&
                          rs.remainingPayableToRider === 0
                            ? lang === 'bn'
                              ? 'সেটেলড'
                              : 'Settled'
                            : lang === 'bn'
                              ? 'প্রুফসহ সেটেল'
                              : 'Settle Proof'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Daily Expense Entry & Ledger */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
              <Receipt className="w-4 h-4 text-slate-700" />
              <span>{lang === 'bn' ? 'দৈনিক বাজার ও খরচ' : 'Daily Expenses'}</span>
            </h2>
            <select
              value={expenseSort}
              onChange={(e) => setExpenseSort(e.target.value as 'newest' | 'amount_desc')}
              className="min-h-[32px] px-2 py-1 text-xs border border-slate-200 rounded-lg bg-white print:hidden"
            >
              <option value="newest">Newest</option>
              <option value="amount_desc">Highest Amount</option>
            </select>
          </div>

          {canManage && (
            <form
              onSubmit={handleAddExpense}
              className="p-4 border-b border-slate-100 bg-slate-50/60 space-y-2.5 print:hidden"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                  className="sm:col-span-4 min-h-[40px] px-2.5 py-1.5 text-base sm:text-xs border border-slate-200 rounded-xl bg-white"
                >
                  <option value="bazaar">Bazaar</option>
                  <option value="packaging">Packaging</option>
                  <option value="gas">Gas & Oil</option>
                  <option value="rider">Rider Extra</option>
                  <option value="other">Other</option>
                </select>
                <input
                  type="number"
                  required
                  min={1}
                  placeholder="Amount (৳)"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  className="sm:col-span-3 min-h-[40px] px-3 py-1.5 text-base sm:text-xs font-mono border border-slate-200 rounded-xl bg-white"
                />
                <input
                  type="text"
                  required
                  placeholder={lang === 'bn' ? 'খরচের বিবরণ…' : 'Expense title…'}
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  className="sm:col-span-5 min-h-[40px] px-3 py-1.5 text-base sm:text-xs border border-slate-200 rounded-xl bg-white"
                />
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder={lang === 'bn' ? 'নোট (ঐচ্ছিক)' : 'Optional note'}
                  value={expNotes}
                  onChange={(e) => setExpNotes(e.target.value)}
                  className="flex-1 min-h-[38px] px-3 py-1.5 text-base sm:text-xs border border-slate-200 rounded-xl bg-white"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'খরচ যোগ' : 'Log Expense'}</span>
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {filteredExpenses.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No expenses recorded for this date range.
              </div>
            ) : (
              filteredExpenses.map((exp) => (
                <div
                  key={exp.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{exp.title}</div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {exp.date} · {exp.category} · {exp.createdBy}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono tabular-nums font-bold text-slate-900">
                      {formatTaka(exp.amount)}
                    </span>
                    {canManage && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          onRunAction('delete_expense', { id: exp.id }, 'Removed expense.')
                        }
                        aria-label="Delete expense"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer print:hidden"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Permanent Rider Settlement History Ledger */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
            <Wallet className="w-4 h-4 text-emerald-700" />
            <span>
              {lang === 'bn' ? 'রাইডার সেটেলমেন্ট হিস্টোরি' : 'Rider Settlement History Ledger'}
            </span>
          </h2>
          <span className="text-xs font-mono text-slate-500">{filteredSettlements.length} entries</span>
        </div>

        {filteredSettlements.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No rider settlements logged for this date range.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] uppercase text-slate-500">
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Rider</th>
                  <th className="px-4 py-2.5 text-right">Deliveries</th>
                  <th className="px-4 py-2.5 text-right">COD</th>
                  <th className="px-4 py-2.5 text-right">Rider Pay</th>
                  <th className="px-4 py-2.5 text-right">Net Handover</th>
                  <th className="px-4 py-2.5">Payment Proof (Method · TrxID · Note)</th>
                  <th className="px-4 py-2.5">Settled By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {filteredSettlements.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5 text-slate-600">{s.date}</td>
                    <td className="px-4 py-2.5 font-sans font-semibold text-slate-900">
                      <button
                        type="button"
                        onClick={() => onOpenRiderProfile?.(s.riderId)}
                        className="hover:text-amber-800 hover:underline cursor-pointer"
                      >
                        {s.riderName}
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-right">{s.deliveredCount}</td>
                    <td className="px-4 py-2.5 text-right">{formatTaka(s.codCollected)}</td>
                    <td className="px-4 py-2.5 text-right text-amber-800">
                      -{formatTaka(s.riderEarnings)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold">
                      {(s.netPayableToRider ?? 0) > 0 ? (
                        <span className="text-indigo-700">
                          Pay {formatTaka(s.netPayableToRider || 0)}
                        </span>
                      ) : (
                        <span className="text-emerald-800">
                          {formatTaka(s.netCashHandedOver)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-sans">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-[10px] font-bold uppercase text-indigo-800">
                          {s.paymentMethod || 'cash'}
                        </span>
                        {s.paymentTrxId && (
                          <CopyableText
                            text={s.paymentTrxId}
                            className="font-mono text-[11px] text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded"
                          />
                        )}
                      </div>
                      {s.paymentNote && (
                        <div className="text-[11px] text-slate-500 mt-0.5">{s.paymentNote}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-sans text-slate-500">{s.settledBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Per-Dish Cost, Margin & Profit Breakdown */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {lang === 'bn'
                  ? 'ডিশ-ভিত্তিক কস্ট, মার্জিন ও প্রফিট বিশ্লেষণ'
                  : 'Per-Dish Cost, Margin & Profit Breakdown'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {lang === 'bn'
                  ? 'ডেলিভার্ড অর্ডার ও নির্ধারিত ইউনিট কস্টের ভিত্তিতে হিসাব করা হয়েছে।'
                  : 'Computed strictly from delivered orders and configured dish unit costs.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 print:hidden">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={dishSort}
              onChange={(e) => setDishSort(e.target.value as DishSort)}
              aria-label="Sort dish profit breakdown"
              className="min-h-[34px] px-2.5 py-1 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="revenue_desc">Highest Revenue</option>
              <option value="profit_desc">Highest Profit</option>
              <option value="margin_desc">Highest Margin %</option>
              <option value="qty_desc">Most Qty Sold</option>
              <option value="name_asc">Name (A–Z)</option>
            </select>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-slate-100 border-b border-slate-100">
          <div className="bg-white px-4 py-3">
            <div className="text-[10px] font-semibold uppercase text-slate-500">
              Configured Cost
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {formatTaka(dishBreakdown.configuredCostTotal)}
            </div>
          </div>
          <div className="bg-white px-4 py-3">
            <div className="text-[10px] font-semibold uppercase text-slate-500">
              Known Gross Profit
            </div>
            <div
              className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                dishBreakdown.knownGrossProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatTaka(dishBreakdown.knownGrossProfit)}
            </div>
          </div>
          <div className="bg-white px-4 py-3">
            <div className="text-[10px] font-semibold uppercase text-slate-500">
              Blended Margin
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {dishBreakdown.blendedMarginPercent !== null
                ? `${dishBreakdown.blendedMarginPercent}%`
                : '—'}
            </div>
          </div>
          <div className="bg-white px-4 py-3">
            <div className="text-[10px] font-semibold uppercase text-slate-500">
              Dishes Missing Cost
            </div>
            <div
              className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                dishBreakdown.missingCostCount > 0 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {dishBreakdown.missingCostCount}
            </div>
          </div>
        </div>

        {dishBreakdown.rows.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            {lang === 'bn'
              ? 'এই তারিখে কোনো ডেলিভার্ড ডিশ পাওয়া যায়নি।'
              : 'No delivered dishes found for this date range.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] uppercase text-slate-500">
                  <th className="px-4 py-2.5">Dish</th>
                  <th className="px-4 py-2.5 text-right">Qty Sold</th>
                  <th className="px-4 py-2.5 text-right">Avg Price</th>
                  <th className="px-4 py-2.5 text-right">Unit Cost</th>
                  <th className="px-4 py-2.5 text-right">Revenue</th>
                  <th className="px-4 py-2.5 text-right">Est. Cost</th>
                  <th className="px-4 py-2.5 text-right">Gross Profit</th>
                  <th className="px-4 py-2.5 text-right">Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dishBreakdown.rows.map((r) => {
                  const isEditing = editingCostId === r.menuItemId;
                  return (
                    <tr key={r.menuItemId} className="hover:bg-slate-50/60">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">
                          {lang === 'bn' ? r.nameBn : r.nameEn}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {lang === 'bn' ? r.nameEn : r.nameBn}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {Number.isInteger(r.qtySold) ? r.qtySold : r.qtySold.toFixed(1)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatTaka(r.avgSellingPrice)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1 justify-end">
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={editingCostValue}
                              onChange={(e) => setEditingCostValue(e.target.value)}
                              className="w-20 min-h-[30px] px-2 py-0.5 text-xs font-mono border border-amber-400 rounded-md bg-white text-right"
                              autoFocus
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleSaveInlineCost(r.menuItemId)}
                              aria-label="Save cost"
                              className="w-7 h-7 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center cursor-pointer disabled:opacity-50"
                            >
                              <Save className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCostId(null);
                                setEditingCostValue('');
                              }}
                              aria-label="Cancel cost edit"
                              className="w-7 h-7 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            {r.unitCost !== undefined ? (
                              <span className="font-mono tabular-nums text-slate-900">
                                {formatTaka(r.unitCost)}
                              </span>
                            ) : (
                              <span className="text-[11px] font-medium text-amber-700">
                                Set Cost
                              </span>
                            )}
                            {canManage && r.hasMenuItem && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCostId(r.menuItemId);
                                  setEditingCostValue(
                                    r.unitCost !== undefined ? String(r.unitCost) : ''
                                  );
                                }}
                                aria-label={`Edit cost for ${r.nameEn}`}
                                className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-amber-700 cursor-pointer print:hidden"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatTaka(r.revenue)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                        {r.totalCost !== undefined ? formatTaka(r.totalCost) : '—'}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums font-bold ${
                          r.grossProfit === undefined
                            ? 'text-slate-400'
                            : r.grossProfit >= 0
                              ? 'text-emerald-700'
                              : 'text-red-700'
                        }`}
                      >
                        {r.grossProfit !== undefined ? formatTaka(r.grossProfit) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {r.marginPercent !== undefined ? (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              r.marginPercent >= 30
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : r.marginPercent >= 15
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : 'bg-red-50 text-red-800 border border-red-200'
                            }`}
                          >
                            {r.marginPercent}%
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Sortable Order Financial Ledger */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">
            {lang === 'bn' ? 'অর্ডার-ভিত্তিক আয় লেজার' : 'Order Revenue Ledger'}
          </h2>
          <div className="flex items-center gap-1.5 print:hidden">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={ledgerSort}
              onChange={(e) => setLedgerSort(e.target.value as LedgerSort)}
              className="min-h-[34px] px-2.5 py-1 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="newest">Newest First</option>
              <option value="amount_desc">Highest Total Bill</option>
              <option value="cod_desc">Highest COD Due</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] uppercase text-slate-500">
                <th className="px-4 py-2.5">Token</th>
                <th className="px-4 py-2.5">Customer</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Total</th>
                <th className="px-4 py-2.5 text-right">MFS Paid</th>
                <th className="px-4 py-2.5 text-right">COD Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOrders.slice(0, 30).map((o) => (
                <tr key={o.id}>
                  <td className="px-4 py-2.5 font-mono font-bold text-slate-900">{o.boxToken}</td>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-slate-800">{o.customerName}</div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-400">
                      <CopyableText
                        text={o.customerPhone}
                        className="font-mono text-[11px] text-slate-600"
                      />
                      <span>· {getLocalDateStr(o.placedAt)}</span>
                      {o.mfsTrxId && (
                        <CopyableText
                          text={o.mfsTrxId}
                          className="font-mono text-[10px] text-amber-900 bg-amber-50 px-1 rounded"
                        />
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 capitalize text-slate-600">
                    {o.orderStatus.replace(/_/g, ' ')}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                    {formatTaka(o.totalAmount)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-800">
                    {o.advancePaid > 0 ? formatTaka(o.advancePaid) : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-900">
                    {formatTaka(o.codDue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Settlement Payment Proof Modal */}
      {settleTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={() => setSettleTarget(null)}
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
          />
          <form
            onSubmit={handleConfirmSettleWithProof}
            className="relative z-10 w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Settle Shift — {settleTarget.riderName}
                </h3>
                <p className="text-xs text-slate-500">
                  Attach payment method, TrxID & note for permanent records.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettleTarget(null)}
                className="w-9 h-9 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3.5">
              <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 font-mono">
                <div>
                  <span className="text-[10px] font-sans text-slate-500 block">Gross COD</span>
                  <strong>{formatTaka(settleTarget.grossCod)}</strong>
                </div>
                <div>
                  <span className="text-[10px] font-sans text-slate-500 block">Rider Pay</span>
                  <strong className="text-amber-800">-{formatTaka(settleTarget.earnings)}</strong>
                </div>
                <div>
                  <span className="text-[10px] font-sans text-slate-500 block">
                    {settleTarget.payableToRider > 0 ? 'Pay to Rider' : 'Net Handover'}
                  </span>
                  <strong
                    className={
                      settleTarget.payableToRider > 0 ? 'text-indigo-700' : 'text-emerald-800'
                    }
                  >
                    {settleTarget.payableToRider > 0
                      ? formatTaka(settleTarget.payableToRider)
                      : formatTaka(settleTarget.netHandover)}
                  </strong>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Payment Method *
                </label>
                <select
                  value={settleMethod}
                  onChange={(e) => setSettleMethod(e.target.value as SettlementPaymentMethod)}
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl bg-white"
                >
                  <option value="cash">Cash Handover</option>
                  <option value="bkash">bKash</option>
                  <option value="nagad">Nagad</option>
                  <option value="rocket">Rocket</option>
                  <option value="bank">Bank Transfer</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  TrxID / Reference {settleMethod !== 'cash' ? '*' : '(Optional)'}
                </label>
                <input
                  type="text"
                  required={settleMethod !== 'cash'}
                  value={settleTrxId}
                  onChange={(e) => setSettleTrxId(e.target.value)}
                  placeholder={settleMethod === 'cash' ? 'e.g. CASH-LUNCH-01' : 'e.g. BK8X9A12LM'}
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono uppercase border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Settlement Note
                </label>
                <textarea
                  rows={2}
                  value={settleNote}
                  onChange={(e) => setSettleNote(e.target.value)}
                  placeholder="Write any verification note or deduction…"
                  className="w-full px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSettleTarget(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Confirm & Save Proof
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Rider Modal */}
      {showRiderModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={() => setShowRiderModal(false)}
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
          />
          <form
            onSubmit={handleAddRider}
            className="relative z-10 w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {lang === 'bn' ? 'নতুন রাইডার অ্যাকাউন্ট' : 'Add Rider Account'}
              </h3>
              <button
                type="button"
                onClick={() => setShowRiderModal(false)}
                className="w-9 h-9 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={riderName}
                  onChange={(e) => setRiderName(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone *</label>
                  <input
                    type="tel"
                    required
                    value={riderPhone}
                    onChange={(e) => setRiderPhone(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Username *</label>
                  <input
                    type="text"
                    required
                    value={riderUsername}
                    onChange={(e) => setRiderUsername(e.target.value)}
                    placeholder="rider3"
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Password *</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Min 8 chars"
                    value={riderPassword}
                    onChange={(e) => setRiderPassword(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Per Stop (৳)</label>
                  <input
                    type="number"
                    value={riderComm}
                    onChange={(e) => setRiderComm(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Bonus (৳)</label>
                  <input
                    type="number"
                    value={riderBonus}
                    onChange={(e) => setRiderBonus(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
              <p className="text-[10px] text-slate-500 -mt-1.5">
                {lang === 'bn'
                  ? 'নিরাপত্তার জন্য কমপক্ষে ৮ অক্ষর (অক্ষর + সংখ্যা) দিন।'
                  : 'Password must be at least 8 characters with both letters and numbers.'}
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Zones</label>
                <div className="flex flex-wrap gap-1.5">
                  {state.zones.map((z) => {
                    const active = riderZones.includes(z.code);
                    return (
                      <button
                        key={z.id}
                        type="button"
                        onClick={() =>
                          setRiderZones((prev) =>
                            prev.includes(z.code)
                              ? prev.filter((c) => c !== z.code)
                              : [...prev, z.code]
                          )
                        }
                        className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                          active
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        Zone {z.code}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRiderModal(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer"
              >
                Save Rider
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
