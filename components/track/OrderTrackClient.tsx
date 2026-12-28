'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  Bike,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Globe,
  Loader2,
  MapPin,
  Navigation,
  Package,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
  X,
  XCircle,
} from 'lucide-react';
import { useLiveSync } from '@/hooks/useLiveSync';
import { COPY, type Lang } from '@/lib/i18n';
import {
  calculateLinearUnitPrice,
  englishToBanglaDigits,
  formatTaka,
  normalizeBdPhone,
} from '@/lib/numerals';
import type {
  BrandConfig,
  DeliveryZone,
  MealSlot,
  MenuItem,
  OrderStatus,
  PublicOrderTrackPayload,
} from '@/lib/types';
import { downloadOrderInvoicePng } from '@/lib/invoice-png';
import {
  getNotificationPermission,
  isNotificationSupported,
  requestBrowserNotificationPermission,
  sendBrowserNotification,
} from '@/lib/notifications';
import BrandLogo from '@/components/ui/BrandLogo';
import CopyableText from '@/components/ui/CopyableText';
import LiveRiderMap from '@/components/maps/LiveRiderMap';
import MapsQuotaBanner from '@/components/maps/MapsQuotaBanner';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';
import CartDrawer from '@/components/storefront/CartDrawer';
import { useCart } from '@/components/storefront/CartProvider';
import CustomerBottomNav from '@/components/storefront/CustomerBottomNav';

const emptySubscribe = () => () => {};

export const LAST_ORDER_STORAGE_KEY = 'ghoroa_last_tracked_order_v1';
const TRACK_ALERTS_STORAGE_KEY = 'ghoroa_track_alerts_v1';

const STATUS_NOTIF_LABEL: Record<OrderStatus, { en: string; bn: string }> = {
  pending: { en: 'Order Placed', bn: 'অর্ডার জমা হয়েছে' },
  approved: { en: 'Order Confirmed by Kitchen', bn: 'কিচেন অর্ডার কনফার্ম করেছে' },
  packed: { en: 'Meal Box Packed & Ready', bn: 'খাবারের বক্স প্যাক হয়ে গেছে' },
  out_for_delivery: { en: 'Rider Is On the Way!', bn: 'রাইডার আপনার খাবারের সাথে রওনা দিয়েছে!' },
  delivered: { en: 'Meal Delivered — Enjoy!', bn: 'খাবার ডেলিভারি সম্পন্ন হয়েছে!' },
  returned: { en: 'Delivery Returned', bn: 'ডেলিভারি রিটার্ন হয়েছে' },
  unreachable: { en: 'Rider Could Not Reach You', bn: 'রাইডার ফোনে যোগাযোগ করতে পারেনি' },
  cancelled: { en: 'Order Cancelled', bn: 'অর্ডার বাতিল করা হয়েছে' },
  rejected: { en: 'Order Rejected', bn: 'অর্ডার গ্রহণ করা হয়নি' },
};

const CANCEL_REASONS = [
  { bn: 'পরিকল্পনা পরিবর্তন হয়েছে', en: 'Plans changed' },
  { bn: 'ভুল আইটেম বা পরিমাণ দিয়েছি', en: 'Ordered wrong item or portion' },
  { bn: 'ভুল ঠিকানা / সময়', en: 'Wrong address or timing' },
  { bn: 'অন্য কারণ', en: 'Other reason' },
] as const;

const alertsListeners = new Set<() => void>();
function subscribeAlertsPref(cb: () => void) {
  alertsListeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === TRACK_ALERTS_STORAGE_KEY) cb();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    alertsListeners.delete(cb);
    window.removeEventListener('storage', onStorage);
  };
}
function getAlertsPrefSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.localStorage.getItem(TRACK_ALERTS_STORAGE_KEY) === '1' &&
      getNotificationPermission() === 'granted'
    );
  } catch {
    return false;
  }
}
function setAlertsPrefStorage(enabled: boolean) {
  try {
    window.localStorage.setItem(TRACK_ALERTS_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage restriction
  }
  alertsListeners.forEach((cb) => cb());
}

interface RecentOrderBrief {
  id: string;
  boxToken: string;
  orderStatus: OrderStatus;
  totalAmount: number;
  placedAt: string;
}

interface MaskedOrderSummary {
  boxTokenMasked: string;
  orderStatus: OrderStatus;
  totalAmount: number;
  placedAt: string;
}

type TrackResponse = PublicOrderTrackPayload & {
  recentOrders?: RecentOrderBrief[];
};

const STEPS: Array<{
  key: OrderStatus;
  en: string;
  bn: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'pending', en: 'Placed', bn: 'অর্ডার জমা', icon: ClipboardCheck },
  { key: 'approved', en: 'Confirmed', bn: 'কনফার্মড', icon: CheckCircle2 },
  { key: 'packed', en: 'Packed', bn: 'প্যাকড', icon: Package },
  { key: 'out_for_delivery', en: 'On the Way', bn: 'রাইডার রওনা', icon: Bike },
  { key: 'delivered', en: 'Delivered', bn: 'ডেলিভার্ড', icon: Sparkles },
];

function getStepIndex(status: OrderStatus): number {
  const idx = STEPS.findIndex((s) => s.key === status);
  return idx >= 0 ? idx : -1;
}

function formatDhakaTime(iso?: string, lang: Lang = 'bn'): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const formatted = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Dhaka',
  }).format(d);
  return lang === 'bn' ? englishToBanglaDigits(formatted) : formatted;
}

export default function OrderTrackClient({
  brand,
  zones,
  slots = [],
  menuItems = [],
  serverTimeIso = '',
  mapsApiKey,
  initialPhone = '',
  initialToken = '',
  initialOrderId = '',
}: {
  brand: BrandConfig;
  zones: DeliveryZone[];
  slots?: MealSlot[];
  menuItems?: MenuItem[];
  serverTimeIso?: string;
  mapsApiKey: string;
  initialPhone?: string;
  initialToken?: string;
  initialOrderId?: string;
}) {
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [lang, setLang] = useState<Lang>('bn');
  const [phoneInput, setPhoneInput] = useState(initialPhone);
  const [tokenInput, setTokenInput] = useState(initialToken);
  const [activeOrderId, setActiveOrderId] = useState(initialOrderId);

  const [data, setData] = useState<TrackResponse | null>(null);
  const [summaryList, setSummaryList] = useState<MaskedOrderSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloadingPng, setDownloadingPng] = useState(false);

  const alertsEnabled = useSyncExternalStore(
    subscribeAlertsPref,
    getAlertsPrefSnapshot,
    () => false
  );
  const [alertsHint, setAlertsHint] = useState<string | null>(null);
  const prevStatusRef = useRef<Record<string, OrderStatus>>({});

  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState<string>(CANCEL_REASONS[0].bn);
  const [cancelNote, setCancelNote] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const {
    selectedSlotId,
    cartOpen,
    setCartOpen,
    addToCart,
    updatePortion,
    removeLine,
    clearCart,
    getSyncedCart,
    addPulse,
  } = useCart();

  const t = COPY[lang];
  const helplineHref = `tel:${brand.helpline.replace(/[^0-9+]/g, '')}`;

  const syncedCart = useMemo(() => getSyncedCart(menuItems), [getSyncedCart, menuItems]);

  const cartSummary = useMemo(() => {
    const count = syncedCart.length;
    const subtotal = syncedCart.reduce(
      (sum, line) =>
        sum +
        calculateLinearUnitPrice(line.menuItem.baseUnitPrice, line.portion) * line.quantity,
      0
    );
    return { count, subtotal };
  }, [syncedCart]);

  const activeSlot = useMemo(() => {
    const baseNow = Date.parse(serverTimeIso);
    const nowRef = Number.isFinite(baseNow) ? baseNow : 0;
    const byId = slots.find((s) => s.id === selectedSlotId);
    if (byId) return byId;
    const open = slots.find((s) => {
      if (s.status !== 'open') return false;
      const cutoffTs = Date.parse(s.cutoffIso);
      return !Number.isFinite(cutoffTs) || cutoffTs > nowRef;
    });
    return open ?? slots[0] ?? null;
  }, [slots, selectedSlotId, serverTimeIso]);

  const slotOpen = useMemo(() => {
    if (!activeSlot || activeSlot.status !== 'open') return false;
    const baseNow = Date.parse(serverTimeIso);
    const cutoffTs = Date.parse(activeSlot.cutoffIso);
    if (Number.isFinite(baseNow) && Number.isFinite(cutoffTs) && cutoffTs <= baseNow) {
      return false;
    }
    return true;
  }, [activeSlot, serverTimeIso]);

  const bagCountText =
    lang === 'bn' ? englishToBanglaDigits(cartSummary.count) : String(cartSummary.count);

  const fetchOrder = useCallback(
    async (phoneVal: string, tokenVal: string, orderIdVal?: string, silent = false) => {
      const cleanPhone = normalizeBdPhone(phoneVal);
      if (!cleanPhone || cleanPhone.length < 11) {
        if (!silent) {
          setError(
            lang === 'bn'
              ? 'অর্ডার ট্র্যাক করতে আপনার ১১ ডিজিটের মোবাইল নাম্বার দিন।'
              : 'Enter the 11-digit mobile number used for your order.'
          );
        }
        return;
      }
      if (!silent) setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ phone: cleanPhone });
        if (orderIdVal) {
          params.set('orderId', orderIdVal);
        } else if (tokenVal.trim()) {
          params.set('token', tokenVal.trim());
        }
        const res = await fetch(`/api/public/track?${params.toString()}`, {
          cache: 'no-store',
        });
        const json = await res.json();
        if (!res.ok) {
          if (res.status === 401 && json?.requiresToken && Array.isArray(json.summaryList)) {
            setData(null);
            setSummaryList(json.summaryList as MaskedOrderSummary[]);
            if (!silent) {
              setError(
                lang === 'bn'
                  ? 'নিরাপত্তার জন্য মোবাইল নাম্বারের সাথে আপনার বক্স টোকেন (যেমন H-01) অথবা Order ID দিন।'
                  : json.error ||
                      'Enter your Box Token (e.g. H-01) or Order ID with your mobile number to view full details.'
              );
            }
          } else {
            setSummaryList([]);
            if (!silent) setError(json.error || 'Order not found.');
          }
          return;
        }
        setSummaryList([]);
        const nextOrder = (json as TrackResponse).order;
        const prevStatus = prevStatusRef.current[nextOrder.id];
        prevStatusRef.current[nextOrder.id] = nextOrder.orderStatus;
        if (prevStatus && prevStatus !== nextOrder.orderStatus && getAlertsPrefSnapshot()) {
          const stLabel = STATUS_NOTIF_LABEL[nextOrder.orderStatus];
          void sendBrowserNotification({
            title: `${brand.brandName} · #${nextOrder.boxToken}`,
            body: lang === 'bn' ? stLabel.bn : stLabel.en,
            tag: `ghoroa-order-${nextOrder.id}`,
            url: `/track?phone=${encodeURIComponent(cleanPhone)}&token=${encodeURIComponent(
              nextOrder.boxToken
            )}&orderId=${encodeURIComponent(nextOrder.id)}`,
          });
        }
        setData(json as TrackResponse);
        setActiveOrderId(nextOrder.id);
        setTokenInput(nextOrder.boxToken);
        setPhoneInput(cleanPhone);
        try {
          window.localStorage.setItem(
            LAST_ORDER_STORAGE_KEY,
            JSON.stringify({
              phone: cleanPhone,
              token: nextOrder.boxToken,
              orderId: nextOrder.id,
            })
          );
        } catch {
          // Ignore storage error
        }
      } catch {
        if (!silent) {
          setError(
            lang === 'bn'
              ? 'সার্ভারের সাথে সংযোগ করা যাচ্ছে না। আবার চেষ্টা করুন।'
              : 'Network error. Please retry.'
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [lang, brand.brandName]
  );

  // Auto-load from URL query or last saved order on this device
  useEffect(() => {
    let targetPhone = initialPhone;
    let targetToken = initialToken;
    let targetOrderId = initialOrderId;

    if (!targetPhone) {
      try {
        const raw = window.localStorage.getItem(LAST_ORDER_STORAGE_KEY);
        if (raw) {
          const saved = JSON.parse(raw) as { phone?: string; token?: string; orderId?: string };
          if (saved?.phone) {
            targetPhone = saved.phone;
            targetToken = saved.token || '';
            targetOrderId = saved.orderId || '';
          }
        }
      } catch {
        // Ignore storage read errors
      }
    }

    const cleanPhone = normalizeBdPhone(targetPhone);
    if (!cleanPhone || cleanPhone.length < 11) return;

    let cancelled = false;
    const params = new URLSearchParams({ phone: cleanPhone });
    if (targetOrderId) {
      params.set('orderId', targetOrderId);
    } else if (targetToken.trim()) {
      params.set('token', targetToken.trim());
    }

    fetch(`/api/public/track?${params.toString()}`, { cache: 'no-store' })
      .then(async (res) => {
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setPhoneInput(cleanPhone);
          setTokenInput(targetToken);
          if (res.status === 401 && json?.requiresToken && Array.isArray(json.summaryList)) {
            setSummaryList(json.summaryList as MaskedOrderSummary[]);
            setError(
              lang === 'bn'
                ? 'নিরাপত্তার জন্য মোবাইল নাম্বারের সাথে আপনার বক্স টোকেন (যেমন H-01) অথবা Order ID দিন।'
                : json.error ||
                    'Enter your Box Token (e.g. H-01) or Order ID with your mobile number to view full details.'
            );
          } else {
            setSummaryList([]);
            setError(json.error || 'Order not found.');
          }
          return;
        }
        setSummaryList([]);
        prevStatusRef.current[json.order.id] = json.order.orderStatus;
        setData(json as TrackResponse);
        setActiveOrderId(json.order.id);
        setTokenInput(json.order.boxToken);
        setPhoneInput(cleanPhone);
        setError(null);
      })
      .catch(() => {
        // Silent initial restore failure; user can submit manually
      });

    return () => {
      cancelled = true;
    };
  }, [initialPhone, initialToken, initialOrderId]);

  const trackedPhone = data?.order.customerPhone || '';
  const trackedOrderId = data?.order.id || '';
  const trackedBoxToken = data?.order.boxToken || '';

  const handleLiveTrackSync = useCallback(() => {
    if (trackedPhone && trackedOrderId) {
      void fetchOrder(trackedPhone, trackedBoxToken, trackedOrderId, true);
    }
  }, [trackedPhone, trackedBoxToken, trackedOrderId, fetchOrder]);

  // Dual-mode live sync: Supabase Realtime on Vercel, SSE in local dev, plus 10s visibility-aware polling
  useLiveSync({
    enabled: Boolean(trackedPhone && trackedOrderId),
    onUpdate: handleLiveTrackSync,
    pollIntervalMs: 10_000,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchOrder(phoneInput, tokenInput, '');
  };

  const handleDownloadInvoice = async () => {
    if (!data) return;
    setDownloadingPng(true);
    try {
      await downloadOrderInvoicePng({
        ...data,
        brand: {
          ...data.brand,
          logoUrl: data.brand.logoUrl || brand.logoUrl,
        },
      });
    } finally {
      setDownloadingPng(false);
    }
  };

  const handleToggleAlerts = async () => {
    setAlertsHint(null);
    if (alertsEnabled) {
      setAlertsPrefStorage(false);
      return;
    }
    if (!isNotificationSupported()) {
      setAlertsHint(
        lang === 'bn'
          ? 'এই ব্রাউজারে পুশ নোটিফিকেশন সাপোর্ট করে না।'
          : 'Browser notifications are not supported on this device.'
      );
      return;
    }
    const perm = await requestBrowserNotificationPermission();
    if (perm === 'granted') {
      setAlertsPrefStorage(true);
      void sendBrowserNotification({
        title: lang === 'bn' ? `${brand.brandName} · অ্যালার্ট চালু` : `${brand.brandName} · Alerts On`,
        body:
          lang === 'bn'
            ? 'অর্ডারের স্ট্যাটাস পরিবর্তন হলে সাথে সাথে জানানো হবে।'
            : 'You will be notified live whenever your order status updates.',
        tag: 'ghoroa-track-alerts-on',
        url: '/track',
      });
    } else if (perm === 'denied') {
      setAlertsPrefStorage(false);
      setAlertsHint(
        lang === 'bn'
          ? 'ব্রাউজার সেটিংস থেকে নোটিফিকেশন অনুমতি ব্লক করা আছে।'
          : 'Notifications are blocked in your browser settings.'
      );
    }
  };

  const handleReorder = () => {
    if (!ord) return;
    let added = 0;
    const missingNames: string[] = [];
    clearCart();
    for (const item of ord.items) {
      const fresh = menuItems.find((m) => m.id === item.menuItemId && m.active);
      if (fresh) {
        addToCart(fresh, item.pieces);
        added += 1;
      } else {
        missingNames.push(lang === 'bn' ? item.menuItemNameBn : item.menuItemNameEn);
      }
    }
    if (added === 0) {
      setActionBanner({
        type: 'err',
        text:
          lang === 'bn'
            ? 'এই অর্ডারের খাবারগুলো বর্তমানে মেনুতে সক্রিয় নেই।'
            : 'None of the dishes from this order are currently active on the menu.',
      });
      return;
    }
    if (missingNames.length > 0) {
      setActionBanner({
        type: 'ok',
        text:
          lang === 'bn'
            ? `${englishToBanglaDigits(added)}টি খাবার ব্যাগে যোগ হয়েছে (${missingNames.join(', ')} বর্তমানে বন্ধ)।`
            : `Added ${added} item(s) to bag (${missingNames.join(', ')} unavailable).`,
      });
    } else {
      setActionBanner(null);
    }
    setCartOpen(true);
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ord) return;
    setCancelError(null);
    setCancelling(true);
    try {
      const res = await fetch('/api/public/orders/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: ord.customerPhone,
          orderId: ord.id,
          boxToken: ord.boxToken,
          reason: cancelReason,
          note: cancelNote.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setCancelError(
          json.error ||
            (lang === 'bn'
              ? 'অর্ডার বাতিল করা যায়নি।'
              : 'Could not cancel this order.')
        );
        return;
      }
      setCancelModalOpen(false);
      setCancelNote('');
      setActionBanner({
        type: 'ok',
        text:
          ord.advancePaid > 0
            ? lang === 'bn'
              ? `অর্ডার #${ord.boxToken} বাতিল হয়েছে। আপনার ${formatTaka(ord.advancePaid, lang)} অগ্রিম রিফান্ড তালিকাভুক্ত করা হয়েছে।`
              : `Order #${ord.boxToken} cancelled. Your ${formatTaka(ord.advancePaid, lang)} advance is marked for refund.`
            : lang === 'bn'
              ? `অর্ডার #${ord.boxToken} সফলভাবে বাতিল করা হয়েছে।`
              : `Order #${ord.boxToken} has been cancelled.`,
      });
      await fetchOrder(ord.customerPhone, ord.boxToken, ord.id, true);
    } catch {
      setCancelError(
        lang === 'bn'
          ? 'নেটওয়ার্ক সমস্যা হয়েছে। আবার চেষ্টা করুন।'
          : 'Network error. Please retry.'
      );
    } finally {
      setCancelling(false);
    }
  };

  const ord = data?.order;
  const stepIdx = ord ? getStepIndex(ord.orderStatus) : -1;
  const isFailureState =
    ord && ['returned', 'unreachable', 'cancelled', 'rejected'].includes(ord.orderStatus);

  const stepTimestamps: Partial<Record<OrderStatus, string>> = ord
    ? {
        pending: ord.placedAt,
        approved: ord.approvedAt,
        packed: ord.packedAt,
        delivered: ord.deliveredAt,
      }
    : {};

  return (
    <div className="min-h-screen bg-[#FAF9F7] text-slate-900 pb-24 md:pb-0 overflow-x-clip">
      <MapsQuotaBanner />

      {/* Unified 3-Zone Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-2.5 sm:gap-4">
          <Link href="/" className="shrink-0">
            <BrandLogo
              brandName={brand.brandName}
              brandNameEn={brand.brandNameEn}
              logoUrl={brand.logoUrl}
              accentColor={brand.accentColor}
              size="sm"
              showSubtitle
            />
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-semibold">
            <Link
              href="/"
              className={`text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              {t.navMenu}
            </Link>
            <Link
              href="/track"
              className={`relative py-1 text-amber-800 inline-flex items-center gap-1.5 whitespace-nowrap after:content-[''] after:absolute after:inset-x-0 after:-bottom-[18px] after:h-[2px] after:bg-amber-700 ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              <Navigation className="w-3.5 h-3.5 text-amber-700" />
              <span>{t.navTrack}</span>
            </Link>
            <Link
              href="/story"
              className={`text-slate-600 hover:text-slate-900 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-amber-700" />
              <span>{t.navStory}</span>
            </Link>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton lang={lang} compact className="min-h-[36px] md:min-h-[40px] rounded-xl" />

            <button
              type="button"
              onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')}
              className="min-h-[36px] md:min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5 text-amber-700" />
              <span>{lang === 'bn' ? 'EN' : 'বাংলা'}</span>
            </button>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className={`hidden md:inline-flex min-h-[42px] px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 active:scale-[0.97] text-white text-sm font-semibold items-center gap-2 shadow-sm shadow-amber-900/10 transition-all cursor-pointer ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
              <span>{t.bagButton}</span>
              {isHydrated && (
                <AnimatePresence mode="popLayout">
                  {cartSummary.count > 0 && (
                    <motion.span
                      key={`${cartSummary.count}-${addPulse}`}
                      initial={{ scale: 0.5, opacity: 0 }}
                      animate={
                        addPulse > 0
                          ? { scale: [0.85, 1.48, 0.88, 1.16, 1], opacity: 1 }
                          : { scale: 1, opacity: 1 }
                      }
                      exit={{ scale: 0.5, opacity: 0 }}
                      transition={
                        addPulse > 0
                          ? { duration: 0.48, ease: [0.22, 1, 0.36, 1] }
                          : { type: 'spring', stiffness: 450, damping: 24 }
                      }
                      className="min-w-[20px] h-5 px-1.5 rounded-full bg-white text-amber-900 text-[11px] font-mono tabular-nums font-bold inline-flex items-center justify-center"
                    >
                      {bagCountText}
                    </motion.span>
                  )}
                </AnimatePresence>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Editorial Tracking Hero + Search Banner */}
      <section className="bg-white border-b border-slate-200/80">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-11 space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <p
                className={`text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 ${
                  lang === 'bn' ? 'font-bn tracking-normal' : ''
                }`}
              >
                {lang === 'bn'
                  ? 'লাইভ অর্ডার স্ট্যাটাস · রাইডার লোকেশন · ডেলিভারি এরিয়া'
                  : 'LIVE ORDER STATUS · RIDER GPS · DELIVERY AREAS'}
              </p>
              <h1
                className={`text-2xl sm:text-4xl font-bold tracking-tight text-slate-900 ${
                  lang === 'bn' ? 'font-bn' : ''
                }`}
              >
                {lang === 'bn'
                  ? 'আপনার অর্ডার ও রাইডার ট্র্যাক করুন'
                  : 'Track Your Order & Live Rider'}
              </h1>
              <p
                className={`text-sm text-slate-600 leading-relaxed ${
                  lang === 'bn' ? 'font-bn' : ''
                }`}
              >
                {lang === 'bn'
                  ? 'নিরাপদে অর্ডারের স্ট্যাটাস, রাইডারের লাইভ লোকেশন ও PNG ইনভয়েস দেখতে মোবাইল নাম্বারের সাথে বক্স টোকেন (যেমন H-01) অথবা Order ID দিন।'
                  : 'Enter your order mobile number plus Box Token (e.g. H-01) or Order ID to view kitchen progress, live GPS map, and your PNG receipt.'}
              </p>
            </div>

            <a
              href="#delivery-areas"
              className={`self-start md:self-auto min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              <MapPin className="w-3.5 h-3.5 text-amber-700" />
              <span>{t.deliveryAreasHeading}</span>
            </a>
          </div>

          {/* Elevated Lookup Bar */}
          <div className="bg-[#FAF9F7] border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-3">
            <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6">
                <label className="sr-only" htmlFor="track-phone-input">
                  {lang === 'bn' ? 'মোবাইল নাম্বার' : 'Mobile number'}
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="track-phone-input"
                    type="tel"
                    inputMode="tel"
                    required
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder={
                      lang === 'bn'
                        ? 'মোবাইল নাম্বার (যেমন 01815223344)'
                        : 'Mobile number (e.g. 01815223344)'
                    }
                    className="w-full min-h-[46px] pl-10 pr-3.5 py-2.5 text-base sm:text-sm font-mono border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600"
                  />
                </div>
              </div>

              <div className="sm:col-span-3">
                <label className="sr-only" htmlFor="track-token-input">
                  {lang === 'bn' ? 'টোকেন' : 'Order Token'}
                </label>
                <input
                  id="track-token-input"
                  type="text"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder={lang === 'bn' ? 'টোকেন (যেমন H-01) / Order ID' : 'Box Token (H-01) / Order ID'}
                  className="w-full min-h-[46px] px-3.5 py-2.5 text-base sm:text-sm font-mono border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600"
                />
              </div>

              <div className="sm:col-span-3">
                <button
                  type="submit"
                  disabled={loading}
                  className={`w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm shadow-amber-900/15 transition-colors cursor-pointer disabled:opacity-50 ${
                    lang === 'bn' ? 'font-bn' : ''
                  }`}
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>{lang === 'bn' ? 'অর্ডার খুঁজুন' : 'Track Order'}</span>
                </button>
              </div>
            </form>

            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                <span>{error}</span>
              </div>
            )}

            {summaryList.length > 0 && (
              <div className="pt-2 border-t border-slate-200/70 space-y-2">
                <p
                  className={`text-xs font-semibold text-slate-700 ${
                    lang === 'bn' ? 'font-bn' : ''
                  }`}
                >
                  {lang === 'bn'
                    ? `এই নাম্বারে ${englishToBanglaDigits(summaryList.length)}টি অর্ডার পাওয়া গেছে (সম্পূর্ণ বিবরণ দেখতে বক্স টোকেন দিন):`
                    : `${summaryList.length} order(s) found for this phone (enter Box Token for full details):`}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {summaryList.map((item, idx) => (
                    <div
                      key={`${item.boxTokenMasked}-${item.placedAt}-${idx}`}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-mono font-bold text-slate-800">
                        {item.boxTokenMasked}
                      </span>
                      <span className="text-slate-600 font-medium">
                        {STATUS_NOTIF_LABEL[item.orderStatus]
                          ? lang === 'bn'
                            ? STATUS_NOTIF_LABEL[item.orderStatus].bn
                            : STATUS_NOTIF_LABEL[item.orderStatus].en
                          : item.orderStatus}
                      </span>
                      <span className="font-mono font-semibold text-amber-800">
                        {formatTaka(item.totalAmount, lang)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Quick Recent Orders Switcher */}
            {data?.recentOrders && data.recentOrders.length > 1 && (
              <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center gap-1.5">
                <span
                  className={`text-xs font-medium text-slate-500 mr-1 ${
                    lang === 'bn' ? 'font-bn' : ''
                  }`}
                >
                  {lang === 'bn' ? 'সাম্প্রতিক অর্ডার:' : 'Recent orders:'}
                </span>
                {data.recentOrders.map((ro) => (
                  <button
                    key={ro.id}
                    type="button"
                    onClick={() => void fetchOrder(data.order.customerPhone, ro.boxToken, ro.id)}
                    className={`min-h-[34px] px-3 py-1 rounded-xl border text-xs font-mono font-semibold cursor-pointer transition-colors ${
                      activeOrderId === ro.id
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {ro.boxToken} · {formatTaka(ro.totalAmount, lang)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-7 sm:py-10 space-y-8">
        {/* Active Tracked Order Result */}
        {ord && data ? (
          <div className="space-y-6">
            {/* Status Timeline & Invoice Card */}
            <section className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-7 shadow-sm shadow-slate-900/[0.03] space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-mono font-bold text-sm">
                      {ord.boxToken}
                    </span>
                    <span className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200/80 px-2.5 py-1 rounded-lg">
                      {ord.slotTitle}
                    </span>
                  </div>
                  <h2
                    className={`text-xl sm:text-2xl font-bold text-slate-900 ${
                      lang === 'bn' ? 'font-bn' : ''
                    }`}
                  >
                    {ord.customerName}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 flex items-start gap-1.5">
                    <MapPin className="w-4 h-4 shrink-0 text-amber-700 mt-0.5" />
                    <span>
                      {ord.messAddress}
                      {ord.floorRoom ? ` · ${ord.floorRoom}` : ''} ({ord.zoneName})
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void fetchOrder(ord.customerPhone, ord.boxToken, ord.id)}
                    aria-label="Refresh status"
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                    <span className={lang === 'bn' ? 'font-bn' : ''}>
                      {lang === 'bn' ? 'রিফ্রেশ' : 'Refresh'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleAlerts()}
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      alertsEnabled
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {alertsEnabled ? (
                      <Bell className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <BellOff className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    <span className={lang === 'bn' ? 'font-bn' : ''}>
                      {alertsEnabled
                        ? lang === 'bn'
                          ? 'অ্যালার্ট চালু'
                          : 'Alerts On'
                        : lang === 'bn'
                          ? 'অ্যালার্ট নিন'
                          : 'Alerts Off'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleReorder}
                    className={`min-h-[40px] px-3 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      lang === 'bn' ? 'font-bn' : ''
                    }`}
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-amber-700" />
                    <span>{lang === 'bn' ? 'পুনরায় অর্ডার' : 'Reorder'}</span>
                  </button>
                  {ord.canSelfCancel && (
                    <button
                      type="button"
                      onClick={() => {
                        setCancelError(null);
                        setCancelModalOpen(true);
                      }}
                      className={`min-h-[40px] px-3 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        lang === 'bn' ? 'font-bn' : ''
                      }`}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>{lang === 'bn' ? 'অর্ডার বাতিল' : 'Cancel'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={downloadingPng}
                    onClick={() => void handleDownloadInvoice()}
                    className={`min-h-[40px] px-3.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm shadow-amber-900/15 cursor-pointer disabled:opacity-50 ${
                      lang === 'bn' ? 'font-bn' : ''
                    }`}
                  >
                    {downloadingPng ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    <span>{lang === 'bn' ? 'ইনভয়েস সেভ (PNG)' : 'Save Invoice (PNG)'}</span>
                  </button>
                </div>
              </div>

              {(alertsHint || actionBanner || (ord.canSelfCancel && ord.slotCutoffIso)) && (
                <div className="space-y-2">
                  {ord.canSelfCancel && ord.slotCutoffIso && (
                    <div
                      className={`text-[11px] text-slate-500 flex items-center gap-1.5 ${
                        lang === 'bn' ? 'font-bn' : ''
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      <span>
                        {lang === 'bn'
                          ? `কাট-অফ সময় (${formatDhakaTime(ord.slotCutoffIso, lang)}) পর্যন্ত নিজে থেকেই অর্ডার বাতিল করতে পারবেন।`
                          : `You can self-cancel this order until batch cutoff (${formatDhakaTime(
                              ord.slotCutoffIso,
                              lang
                            )}).`}
                      </span>
                    </div>
                  )}
                  {alertsHint && (
                    <p
                      className={`text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 ${
                        lang === 'bn' ? 'font-bn' : ''
                      }`}
                    >
                      {alertsHint}
                    </p>
                  )}
                  {actionBanner && (
                    <div
                      className={`text-xs font-medium px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                        actionBanner.type === 'ok'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-red-50 border-red-200 text-red-900'
                      } ${lang === 'bn' ? 'font-bn' : ''}`}
                    >
                      <span>{actionBanner.text}</span>
                      <button
                        type="button"
                        onClick={() => setActionBanner(null)}
                        className="p-0.5 hover:opacity-70 cursor-pointer"
                        aria-label="Dismiss"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Failure / Return Banner OR 5-Step Icon Timeline */}
              {isFailureState ? (
                <div className="p-4 sm:p-5 rounded-2xl bg-red-50 border border-red-200 text-red-900 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                    <span className={lang === 'bn' ? 'font-bn' : ''}>
                      {ord.orderStatus === 'returned'
                        ? lang === 'bn'
                          ? 'ডেলিভারি সম্ভব হয়নি — অর্ডার রিটার্ন করা হয়েছে'
                          : 'Delivery Failed — Order Returned'
                        : ord.orderStatus === 'unreachable'
                          ? lang === 'bn'
                            ? 'রাইডার ফোনে পায়নি (Unreachable)'
                            : 'Customer Unreachable'
                          : lang === 'bn'
                            ? 'অর্ডার বাতিল করা হয়েছে'
                            : 'Order Cancelled / Rejected'}
                    </span>
                  </div>
                  {(ord.returnReason || ord.returnNote) && (
                    <p className="text-xs text-red-800 font-bn leading-relaxed">
                      {ord.returnReason}
                      {ord.returnNote ? ` — ${ord.returnNote}` : ''}
                    </p>
                  )}
                  {ord.refundStatus === 'refund_due' && ord.advancePaid > 0 && (
                    <div
                      className={`p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs font-medium ${
                        lang === 'bn' ? 'font-bn' : ''
                      }`}
                    >
                      {lang === 'bn'
                        ? `রিফান্ড বাকি: আপনার প্রদত্ত ${formatTaka(ord.advancePaid, lang)} অগ্রিম টাকা দ্রুত ফেরত দেওয়া হবে। সহায়তার জন্য কল করুন: ${brand.helpline}`
                        : `Refund Due: Your ${formatTaka(
                            ord.advancePaid,
                            lang
                          )} advance payment has been queued for refund. Helpline: ${brand.helpline}`}
                    </div>
                  )}
                </div>
              ) : (
                <div className="pt-2">
                  <div className="grid grid-cols-5 gap-2 sm:gap-3">
                    {STEPS.map((st, idx) => {
                      const done = stepIdx >= idx;
                      const current = stepIdx === idx;
                      const Icon = st.icon;
                      const ts = stepTimestamps[st.key];

                      return (
                        <div key={st.key} className="space-y-2">
                          <div className="flex items-center gap-1.5">
                            <div
                              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                                current
                                  ? 'bg-amber-700 text-white shadow-sm shadow-amber-900/20'
                                  : done
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-100 text-slate-400'
                              }`}
                            >
                              <Icon className="w-4 h-4" />
                            </div>
                            <div
                              className={`h-1.5 flex-1 rounded-full ${
                                done
                                  ? current
                                    ? 'bg-amber-600'
                                    : 'bg-emerald-500'
                                  : 'bg-slate-200'
                              }`}
                            />
                          </div>
                          <div>
                            <div
                              className={`text-[11px] sm:text-xs leading-tight font-bold ${
                                done ? 'text-slate-900' : 'text-slate-400'
                              } ${lang === 'bn' ? 'font-bn' : ''}`}
                            >
                              {lang === 'bn' ? st.bn : st.en}
                            </div>
                            {ts && done && (
                              <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                                {formatDhakaTime(ts, lang)}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* Two-Column Details on Desktop: Rider + Live Map | Itemized Bill */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left 7 cols: Rider Card & Live Map */}
              <div className="lg:col-span-7 space-y-4">
                {data.rider ? (
                  <section className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4 shadow-sm shadow-slate-900/[0.03]">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                          <Bike className="w-6 h-6" />
                        </div>
                        <div>
                          <div
                            className={`text-[11px] font-semibold text-slate-500 ${
                              lang === 'bn' ? 'font-bn' : ''
                            }`}
                          >
                            {lang === 'bn' ? 'আপনার ডেলিভারি রাইডার' : 'Your Delivery Rider'}
                          </div>
                          <div className="text-base font-bold text-slate-900">
                            {data.rider.name}
                          </div>
                          <div className="text-xs font-mono text-slate-600 flex items-center gap-1 mt-0.5">
                            <CopyableText value={data.rider.phone} label="Rider phone" />
                          </div>
                        </div>
                      </div>

                      <a
                        href={`tel:${data.rider.phone}`}
                        className={`min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors ${
                          lang === 'bn' ? 'font-bn' : ''
                        }`}
                      >
                        <Phone className="w-4 h-4" />
                        <span>{lang === 'bn' ? 'রাইডারকে কল দিন' : 'Call Rider'}</span>
                      </a>
                    </div>

                    {ord.orderStatus === 'out_for_delivery' ? (
                      <div className="space-y-2.5">
                        {data.rider.liveLocation?.sharing ? (
                          <>
                            <div className="flex items-center justify-between text-xs text-slate-600 bg-emerald-50/70 border border-emerald-200/70 rounded-xl px-3 py-2">
                              <span
                                className={`font-semibold text-emerald-800 inline-flex items-center gap-1.5 ${
                                  lang === 'bn' ? 'font-bn' : ''
                                }`}
                              >
                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                <span>
                                  {lang === 'bn'
                                    ? 'রাইডারের লাইভ লোকেশন চালু আছে'
                                    : 'Live Rider GPS Active'}
                                </span>
                              </span>
                              <span className="font-mono text-[11px] text-emerald-900 inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                <span>
                                  {formatDhakaTime(data.rider.liveLocation.updatedAt, lang)}
                                </span>
                              </span>
                            </div>
                            <LiveRiderMap
                              mapsApiKey={mapsApiKey}
                              customerLat={ord.lat}
                              customerLng={ord.lng}
                              customerLabel={ord.messAddress}
                              kitchenLat={data.brand.baseLat}
                              kitchenLng={data.brand.baseLng}
                              riderName={data.rider.name}
                              riderLocation={data.rider.liveLocation}
                            />
                          </>
                        ) : (
                          <div
                            className={`p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 ${
                              lang === 'bn' ? 'font-bn' : ''
                            }`}
                          >
                            {lang === 'bn'
                              ? 'রাইডার রওনা দিয়েছেন — লাইভ GPS এখনো শেয়ার করেননি। প্রয়োজনে উপরের বাটনে রাইডারকে সরাসরি কল করুন।'
                              : 'Rider is on the way but live GPS sharing is currently paused. You can call the rider directly above.'}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div
                        className={`p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 ${
                          lang === 'bn' ? 'font-bn' : ''
                        }`}
                      >
                        {ord.orderStatus === 'delivered'
                          ? lang === 'bn'
                            ? 'অর্ডারটি সফলভাবে ডেলিভারি সম্পন্ন হয়েছে।'
                            : 'This order has been delivered.'
                          : lang === 'bn'
                            ? 'রাইডার খাবার নিয়ে বের হলেই এখানে লাইভ GPS ম্যাপ চালু হবে।'
                            : 'Live GPS map will activate here once the rider departs with your meal.'}
                      </div>
                    )}
                  </section>
                ) : (
                  <section
                    className={`bg-white border border-slate-200/90 rounded-2xl p-5 text-xs sm:text-sm text-slate-600 flex items-start gap-3 ${
                      lang === 'bn' ? 'font-bn' : ''
                    }`}
                  >
                    <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
                      <Package className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <p className="font-bold text-slate-900">
                        {lang === 'bn' ? 'রাইডার অ্যাসাইন হওয়ার অপেক্ষায়' : 'Awaiting Rider Assignment'}
                      </p>
                      <p className="leading-relaxed">
                        {lang === 'bn'
                          ? 'অর্ডারটি কনফার্ম হয়ে রাইডার অ্যাসাইন হওয়ার সাথে সাথে এখানে রাইডারের ফোন নাম্বার ও লাইভ লোকেশন দেখা যাবে।'
                          : 'Once your order is confirmed and a rider is assigned, the rider’s phone number and live GPS map will appear here.'}
                      </p>
                    </div>
                  </section>
                )}
              </div>

              {/* Right 5 cols: Order Items & Payment Breakdown */}
              <section className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4 shadow-sm shadow-slate-900/[0.03]">
                <div className="flex items-center justify-between">
                  <h3
                    className={`text-sm font-bold text-slate-900 flex items-center gap-1.5 ${
                      lang === 'bn' ? 'font-bn' : ''
                    }`}
                  >
                    <UtensilsCrossed className="w-4 h-4 text-amber-700" />
                    <span>{lang === 'bn' ? 'অর্ডারের খাবার ও বিল' : 'Order Items & Bill'}</span>
                  </h3>
                  <span className="text-xs font-mono text-slate-500">
                    {lang === 'bn' ? englishToBanglaDigits(ord.totalBoxes) : ord.totalBoxes}{' '}
                    {lang === 'bn' ? 'বক্স' : 'pack(s)'}
                  </span>
                </div>

                <div className="divide-y divide-slate-100 border-t border-b border-slate-100">
                  {ord.items.map((item, idx) => (
                    <div key={idx} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className={`font-semibold text-slate-900 ${lang === 'bn' ? 'font-bn' : ''}`}>
                          {lang === 'bn'
                            ? item.menuItemNameBn || item.menuItemNameEn
                            : item.menuItemNameEn}
                        </div>
                        <div className="text-[11px] text-slate-500 font-bn">
                          {lang === 'bn' ? item.pieceLabelBn : item.pieceLabelEn} × {item.quantity}
                        </div>
                      </div>
                      <div className="font-mono font-bold tabular-nums text-slate-900 shrink-0">
                        {formatTaka(item.lineTotal, lang)}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span className={lang === 'bn' ? 'font-bn' : ''}>
                      {lang === 'bn' ? 'খাবারের মূল্য' : 'Food Subtotal'}
                    </span>
                    <span className="font-mono tabular-nums">{formatTaka(ord.subtotal, lang)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span className={lang === 'bn' ? 'font-bn' : ''}>
                      {lang === 'bn' ? 'প্যাকেজিং চার্জ' : 'Packaging Fee'}
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatTaka(ord.packagingFee, lang)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span className={lang === 'bn' ? 'font-bn' : ''}>
                      {lang === 'bn' ? 'ডেলিভারি চার্জ' : 'Delivery Fee'}
                    </span>
                    <span
                      className={`font-mono tabular-nums ${
                        ord.freeDeliveryApplied ? 'text-emerald-700 font-semibold' : ''
                      }`}
                    >
                      {ord.freeDeliveryApplied
                        ? lang === 'bn'
                          ? 'ফ্রি'
                          : 'FREE'
                        : formatTaka(ord.deliveryFee, lang)}
                    </span>
                  </div>
                  <div className="pt-2.5 border-t border-slate-200 flex justify-between text-sm font-bold text-slate-900">
                    <span className={lang === 'bn' ? 'font-bn' : ''}>
                      {lang === 'bn' ? 'সর্বমোট বিল' : 'Grand Total'}
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatTaka(ord.totalAmount, lang)}
                    </span>
                  </div>
                  {ord.advancePaid > 0 && (
                    <div className="flex justify-between text-emerald-700 font-medium">
                      <span className={lang === 'bn' ? 'font-bn' : ''}>
                        {lang === 'bn' ? 'অগ্রিম পরিশোধ' : 'MFS Advance'}
                        {ord.mfsTrxId ? ` (${ord.mfsTrxId})` : ''}
                      </span>
                      <span className="font-mono tabular-nums">
                        -{formatTaka(ord.advancePaid, lang)}
                      </span>
                    </div>
                  )}
                  <div className="mt-2 p-3 rounded-xl bg-amber-50 border border-amber-200/80 flex justify-between items-center text-sm font-bold text-amber-950">
                    <span className={lang === 'bn' ? 'font-bn' : ''}>
                      {lang === 'bn' ? 'ডেলিভারিতে প্রদেয় (COD)' : 'Cash on Delivery Due'}
                    </span>
                    <span className="font-mono tabular-nums text-base">
                      {formatTaka(ord.codDue, lang)}
                    </span>
                  </div>
                </div>
              </section>
            </div>
          </div>
        ) : (
          /* Quiet Empty Guide before lookup */
          <section className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className={`text-base font-bold text-slate-900 ${lang === 'bn' ? 'font-bn' : ''}`}>
                {lang === 'bn'
                  ? 'এখনো কোনো অর্ডার লোড করা হয়নি'
                  : 'Enter your mobile number above to track'}
              </h2>
              <p className={`text-xs sm:text-sm text-slate-500 ${lang === 'bn' ? 'font-bn' : ''}`}>
                {lang === 'bn'
                  ? 'অর্ডার করার পর আপনার ১১ ডিজিটের মোবাইল নাম্বার দিলেই সাথে সাথে লাইভ আপডেট দেখতে পাবেন।'
                  : 'Use the 11-digit mobile number you ordered with to check live status and download your PNG receipt.'}
              </p>
            </div>
            <Link
              href="/#todays-menu"
              className={`min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              <UtensilsCrossed className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'মেনু দেখুন' : 'Browse Menu'}</span>
            </Link>
          </section>
        )}

        {/* Integrated Delivery Areas & Charges Section */}
        <section
          id="delivery-areas"
          className="pt-8 border-t border-slate-200/80 space-y-5 scroll-mt-20"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              <p
                className={`text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 ${
                  lang === 'bn' ? 'font-bn tracking-normal' : ''
                }`}
              >
                {lang === 'bn' ? 'ক্যাম্পাস ও আশেপাশের জোন' : 'CAMPUS & NEARBY ZONES'}
              </p>
              <h2
                className={`text-2xl font-bold tracking-tight text-slate-900 ${
                  lang === 'bn' ? 'font-bn' : ''
                }`}
              >
                {t.deliveryAreasHeading}
              </h2>
              <p className={`text-xs sm:text-sm text-slate-500 ${lang === 'bn' ? 'font-bn' : ''}`}>
                {t.deliveryAreasSub}
              </p>
            </div>

            <a
              href={helplineHref}
              className={`self-start sm:self-auto min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 transition-colors ${
                lang === 'bn' ? 'font-bn' : ''
              }`}
            >
              <Phone className="w-3.5 h-3.5 text-amber-700" />
              <span>
                {t.helplineLabel}: <span className="font-mono">{brand.helpline}</span>
              </span>
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {zones.map((z) => (
              <div
                key={z.id}
                className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-3 hover:border-amber-300/80 transition-colors"
              >
                <div className="flex items-start gap-2 text-amber-800">
                  <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200/70 flex items-center justify-center shrink-0">
                    <MapPin className="w-4 h-4 text-amber-700" />
                  </div>
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-bold text-slate-900 leading-snug ${
                        lang === 'bn' ? 'font-bn' : ''
                      }`}
                    >
                      {lang === 'bn' ? z.nameBn : z.name}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">{z.code}</div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs pt-2.5 border-t border-slate-100">
                  <span className={`text-slate-500 ${lang === 'bn' ? 'font-bn' : ''}`}>
                    {t.deliveryFeeLabel}
                  </span>
                  <span className="font-mono tabular-nums font-bold text-slate-900 text-sm">
                    {formatTaka(z.deliveryFee, lang)}
                  </span>
                </div>

                {z.freeDeliveryMinBoxes > 0 && (
                  <div
                    className={`text-[11px] text-emerald-700 font-semibold bg-emerald-50/70 border border-emerald-200/60 rounded-lg px-2.5 py-1.5 ${
                      lang === 'bn' ? 'font-bn' : ''
                    }`}
                  >
                    {t.freeOnBoxes(
                      lang === 'bn'
                        ? englishToBanglaDigits(z.freeDeliveryMinBoxes)
                        : String(z.freeDeliveryMinBoxes)
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Clean Footer */}
      <footer className="mt-10 bg-white border-t border-slate-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <BrandLogo
            brandName={brand.brandName}
            brandNameEn={brand.campusName}
            logoUrl={brand.logoUrl}
            accentColor={brand.accentColor}
            size="sm"
            showSubtitle
          />
          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-600">
            <Link href="/" className={`hover:text-amber-800 ${lang === 'bn' ? 'font-bn' : ''}`}>
              {t.navMenu}
            </Link>
            <Link href="/story" className={`hover:text-amber-800 ${lang === 'bn' ? 'font-bn' : ''}`}>
              {t.navStory}
            </Link>
            <a
              href={helplineHref}
              className="inline-flex items-center gap-1.5 text-slate-800 hover:text-amber-800 font-mono"
            >
              <Phone className="w-3.5 h-3.5 text-amber-700" />
              <span>{brand.helpline}</span>
            </a>
          </div>
        </div>
      </footer>

      {/* Unified Mobile Bottom Navigation with persistent Bag */}
      <CustomerBottomNav
        activeTab="track"
        lang={lang}
        helplineHref={helplineHref}
        cartCount={cartSummary.count}
        cartSubtotal={cartSummary.subtotal}
        addPulse={addPulse}
        onOpenBag={() => setCartOpen(true)}
      />

      {/* Inline Self-Service Cancel Confirmation Modal */}
      {isHydrated && cancelModalOpen && ord && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={() => setCancelModalOpen(false)}
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
          />
          <form
            onSubmit={handleConfirmCancel}
            className="relative z-10 w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <XCircle className="w-5 h-5 text-red-600 shrink-0" />
                <h3 className={`text-base font-bold text-slate-900 ${lang === 'bn' ? 'font-bn' : ''}`}>
                  {lang === 'bn' ? `অর্ডার #${ord.boxToken} বাতিল করবেন?` : `Cancel Order #${ord.boxToken}?`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCancelModalOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {ord.advancePaid > 0 && (
                <div
                  className={`p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 ${
                    lang === 'bn' ? 'font-bn' : ''
                  }`}
                >
                  {lang === 'bn'
                    ? `আপনি ${formatTaka(ord.advancePaid, lang)} অগ্রিম পরিশোধ করেছেন। বাতিল করলে এটি স্বয়ংক্রিয়ভাবে রিফান্ড তালিকাভুক্ত হবে।`
                    : `You paid ${formatTaka(
                        ord.advancePaid,
                        lang
                      )} in advance. Cancelling will mark this order for refund.`}
                </div>
              )}

              <div className="space-y-2">
                <label className={`block text-xs font-semibold text-slate-700 ${lang === 'bn' ? 'font-bn' : ''}`}>
                  {lang === 'bn' ? 'বাতিলের কারণ নির্বাচন করুন' : 'Select reason'}
                </label>
                <div className="grid grid-cols-1 gap-1.5">
                  {CANCEL_REASONS.map((r) => {
                    const label = lang === 'bn' ? r.bn : r.en;
                    const selected = cancelReason === label || cancelReason === r.bn;
                    return (
                      <button
                        key={r.en}
                        type="button"
                        onClick={() => setCancelReason(label)}
                        className={`text-left px-3.5 py-2.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                          selected
                            ? 'bg-red-50 border-red-300 text-red-900'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        } ${lang === 'bn' ? 'font-bn' : ''}`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className={`block text-xs font-semibold text-slate-700 mb-1 ${lang === 'bn' ? 'font-bn' : ''}`}>
                  {lang === 'bn' ? 'অতিরিক্ত নোট (ঐচ্ছিক)' : 'Optional note'}
                </label>
                <textarea
                  rows={2}
                  maxLength={180}
                  value={cancelNote}
                  onChange={(e) => setCancelNote(e.target.value)}
                  placeholder={lang === 'bn' ? 'সংক্ষেপে লিখুন…' : 'Short note for the kitchen…'}
                  className={`w-full px-3 py-2 text-base sm:text-xs border border-slate-200 rounded-xl ${
                    lang === 'bn' ? 'font-bn' : ''
                  }`}
                />
              </div>

              {cancelError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                  {cancelError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCancelModalOpen(false)}
                  className={`min-h-[42px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer ${
                    lang === 'bn' ? 'font-bn' : ''
                  }`}
                >
                  {lang === 'bn' ? 'রাখুন' : 'Keep Order'}
                </button>
                <button
                  type="submit"
                  disabled={cancelling}
                  className={`min-h-[42px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                    lang === 'bn' ? 'font-bn' : ''
                  }`}
                >
                  {cancelling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{lang === 'bn' ? 'নিশ্চিত বাতিল করুন' : 'Confirm Cancel'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Shared Slide-Over Cart Drawer */}
      {isHydrated && (
        <MotionConfig reducedMotion="user">
          <CartDrawer
            open={cartOpen}
            onClose={() => setCartOpen(false)}
            lang={lang}
            mapsApiKey={mapsApiKey}
            brand={brand}
            zones={zones}
            activeSlot={activeSlot}
            slotOpen={slotOpen}
            menuItems={menuItems}
            cart={syncedCart}
            onUpdatePortion={updatePortion}
            onRemoveLine={removeLine}
            onClearCart={clearCart}
            onOrderSuccess={(placedOrder) => {
              void fetchOrder(
                placedOrder.customerPhone,
                placedOrder.boxToken,
                placedOrder.id
              );
            }}
          />
        </MotionConfig>
      )}
    </div>
  );
}
