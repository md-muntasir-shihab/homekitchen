'use client';

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bell,
  BellOff,
  BellRing,
  ChefHat,
  Clock,
  ExternalLink,
  Globe,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Palette,
  RefreshCw,
  Settings,
  ShoppingBag,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
} from 'lucide-react';
import { ADMIN_COPY } from '@/lib/admin-i18n';
import { useLiveSync } from '@/hooks/useLiveSync';
import {
  getNotificationPermission,
  isNotificationSupported,
  requestBrowserNotificationPermission,
  sendBrowserNotification,
} from '@/lib/notifications';
import { formatTaka } from '@/lib/numerals';
import BrandLogo from '@/components/ui/BrandLogo';
import MapsQuotaBanner from '@/components/maps/MapsQuotaBanner';
import MenuEditorTab from './MenuEditorTab';
import HeroBrandTab from './HeroBrandTab';
import SlotsZonesTab from './SlotsZonesTab';
import OrdersQueueTab from './OrdersQueueTab';
import KitchenBatchTab from './KitchenBatchTab';
import CustomersCrmTab from './CustomersCrmTab';
import DailyAccountsTab from './DailyAccountsTab';
import CustomerProfileModal from './CustomerProfileModal';
import RiderProfileModal from './RiderProfileModal';
import SetupIntegrationsTab from './SetupIntegrationsTab';
import type { AdminActionRunner, AdminLang, AdminStatePayload, AdminUserSession } from './types';

type AdminTabId =
  | 'orders'
  | 'menu'
  | 'hero_brand'
  | 'slots_zones'
  | 'kitchen'
  | 'customers'
  | 'accounts'
  | 'setup';

const ADMIN_ALERTS_STORAGE_KEY = 'ghoroa_admin_alerts_v1';
const adminAlertsListeners = new Set<() => void>();

function subscribeAdminAlerts(cb: () => void) {
  adminAlertsListeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === ADMIN_ALERTS_STORAGE_KEY) cb();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    adminAlertsListeners.delete(cb);
    window.removeEventListener('storage', onStorage);
  };
}

function getAdminAlertsSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.localStorage.getItem(ADMIN_ALERTS_STORAGE_KEY) === '1' &&
      getNotificationPermission() === 'granted'
    );
  } catch {
    return false;
  }
}

function setAdminAlertsStorage(enabled: boolean) {
  try {
    window.localStorage.setItem(ADMIN_ALERTS_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage error
  }
  adminAlertsListeners.forEach((cb) => cb());
}

export default function AdminClient({ mapsApiKey = '' }: { mapsApiKey?: string }) {
  const router = useRouter();
  // Keep Bearer token strictly in React memory (never persisted to localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AdminUserSession | null>(null);
  const [state, setState] = useState<AdminStatePayload | null>(null);
  const seenOrderIdsRef = useRef<Set<string> | null>(null);
  const browserAlertsOn = useSyncExternalStore(
    subscribeAdminAlerts,
    getAdminAlertsSnapshot,
    () => false
  );

  // Admin defaults to English ('en') with live EN / BN switch
  const [lang, setLang] = useState<AdminLang>('en');
  const [username, setUsername] = useState('owner');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTabId>('orders');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showNotifs, setShowNotifs] = useState(false);

  // Unified One-Click Customer & Rider Profile Popup states
  const [selectedCustomerPhone, setSelectedCustomerPhone] = useState<string | null>(null);
  const [selectedRiderId, setSelectedRiderId] = useState<string | null>(null);

  const t = ADMIN_COPY[lang];

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 3200);
  };

  const fetchState = useCallback(async (authToken: string) => {
    try {
      const res = await fetch('/api/admin/state', {
        headers: { Authorization: `Bearer ${authToken}` },
        cache: 'no-store',
      });
      if (res.status === 401) {
        setToken(null);
        setUser(null);
        setState(null);
        return;
      }
      if (res.ok) {
        const data: AdminStatePayload = await res.json();
        const incomingIds = new Set(data.orders.map((o) => o.id));
        if (seenOrderIdsRef.current === null) {
          seenOrderIdsRef.current = incomingIds;
        } else {
          const newOrders = data.orders.filter(
            (o) => !seenOrderIdsRef.current!.has(o.id)
          );
          seenOrderIdsRef.current = incomingIds;
          if (newOrders.length > 0 && getAdminAlertsSnapshot()) {
            const first = newOrders[0];
            void sendBrowserNotification({
              title:
                newOrders.length === 1
                  ? `New Order #${first.boxToken} · ${formatTaka(first.totalAmount)}`
                  : `${newOrders.length} New Orders Received`,
              body:
                newOrders.length === 1
                  ? `${first.customerName} (${first.zoneCode})`
                  : `Latest: #${first.boxToken} — ${first.customerName} (${first.zoneCode})`,
              tag: `ghoroa-admin-order-${first.id}`,
              url: '/admin',
            });
          }
        }
        setState(data);
      }
    } catch {
      // Transient error
    }
  }, []);

  const handleLiveAdminSync = useCallback(() => {
    if (token) void fetchState(token);
  }, [token, fetchState]);

  // Dual-mode live sync: Supabase Realtime on Vercel, SSE in local dev, plus smart visibility polling
  useLiveSync({
    enabled: Boolean(token),
    onUpdate: handleLiveAdminSync,
    pollIntervalMs: 15_000,
  });

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || 'Sign-in failed.');
        return;
      }
      setToken(data.token);
      setUser(data.user);
      setPassword('');
      void fetchState(data.token);
    } catch {
      setLoginError('Network error. Please retry.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    const activeToken = token;
    setToken(null);
    setUser(null);
    setState(null);
    if (!activeToken) return;
    try {
      await fetch('/api/admin/auth', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${activeToken}` },
      });
    } catch {
      // Clear local session regardless of transient network errors
    }
  };

  const runAction: AdminActionRunner = async (action, payload, successMessage) => {
    if (!token) return false;
    setBusy(true);
    try {
      const res = await fetch('/api/admin/action', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action, payload }),
      });
      if (res.status === 401) {
        setToken(null);
        setUser(null);
        setState(null);
        return false;
      }
      const data = await res.json();
      if (!res.ok) {
        showToast('err', data.error || 'Action failed.');
        return false;
      }
      if (data.state) setState(data.state);
      if (successMessage) showToast('ok', successMessage);
      return true;
    } catch {
      showToast('err', 'Network error while saving changes.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Staff Login Gate
  if (!token || !user) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-amber-800">
              <Lock className="w-3.5 h-3.5" />
              <span>Staff Operations Console</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900">ঘরোয়া Admin Sign In</h1>
            <p className="text-xs text-slate-500">
              Manage Orders, Meal Slots, Kitchen Formulas, Menu, Customer CRM & Daily Accounts.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Username</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="owner"
                className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-amber-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter staff password"
                className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-amber-700"
              />
            </div>

            {loginError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              {loggingIn ? 'Signing in…' : 'Sign In to Admin Panel'}
            </button>
          </form>

          <div className="pt-4 border-t border-slate-100 space-y-2 text-xs text-slate-500">
            <div className="font-medium text-slate-700">Quick role fill (default pass: 1234):</div>
            <div className="flex flex-wrap gap-1.5">
              {(['owner', 'manager', 'kitchen'] as const).map((roleUser) => (
                <button
                  key={roleUser}
                  type="button"
                  onClick={() => {
                    setUsername(roleUser);
                    setPassword('1234');
                  }}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-xs cursor-pointer"
                >
                  {roleUser}
                </button>
              ))}
            </div>
            <div className="pt-2 flex items-center justify-between">
              <Link href="/" className="text-amber-800 hover:underline font-medium">
                ← Back to Storefront
              </Link>
              <Link href="/rider" className="text-slate-600 hover:underline">
                Rider Portal →
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const canManage = user.role === 'owner' || user.role === 'manager';
  const unreadCount = state?.notifications.filter((n) => !n.read).length || 0;
  const pendingOrdersCount =
    state?.orders.filter((o) => o.orderStatus === 'pending').length || 0;

  const navItems: Array<{ id: AdminTabId; label: string; icon: React.ReactNode; badge?: number }> = [
    {
      id: 'orders',
      label: t.tabs.orders,
      icon: <ShoppingBag className="w-4 h-4" />,
      badge: pendingOrdersCount > 0 ? pendingOrdersCount : undefined,
    },
    { id: 'slots_zones', label: t.tabs.slots_zones, icon: <Clock className="w-4 h-4" /> },
    { id: 'kitchen', label: t.tabs.kitchen, icon: <ChefHat className="w-4 h-4" /> },
    { id: 'menu', label: t.tabs.menu, icon: <UtensilsCrossed className="w-4 h-4" /> },
    { id: 'customers', label: t.tabs.customers, icon: <Users className="w-4 h-4" /> },
    { id: 'accounts', label: t.tabs.accounts, icon: <Wallet className="w-4 h-4" /> },
    { id: 'hero_brand', label: t.tabs.hero_brand, icon: <Palette className="w-4 h-4" /> },
    ...(user.role === 'owner'
      ? [{ id: 'setup' as const, label: t.tabs.setup, icon: <Settings className="w-4 h-4" /> }]
      : []),
  ];

  const selectedCustomer =
    selectedCustomerPhone && state ? state.customers[selectedCustomerPhone] || null : null;
  const selectedRider =
    selectedRiderId && state ? state.riders.find((r) => r.id === selectedRiderId) || null : null;

  const selectTab = (id: AdminTabId) => {
    setActiveTab(id);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 bg-white border-r border-slate-200 shrink-0 flex-col sticky top-0 h-screen print:hidden">
        <div className="h-16 px-4 border-b border-slate-200 flex items-center justify-between gap-2">
          {state?.brand ? (
            <BrandLogo
              brandName={state.brand.brandName}
              brandNameEn="Admin"
              logoUrl={state.brand.logoUrl}
              accentColor={state.brand.accentColor}
              size="sm"
              showSubtitle
            />
          ) : (
            <div className="flex items-center gap-2 min-w-0">
              <LayoutDashboard className="w-4 h-4 text-amber-700 shrink-0" />
              <span className="font-bold text-slate-900 truncate font-bn">ঘরোয়া Admin</span>
            </div>
          )}
          <span className="text-[11px] font-mono text-slate-500 capitalize shrink-0">
            {user.role}
          </span>
        </div>

        <nav className="p-3 flex flex-col gap-1 flex-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`font-mono tabular-nums px-1.5 py-0.5 rounded-md text-[10px] shrink-0 ${
                      active ? 'bg-amber-500 text-slate-950' : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 flex flex-col gap-2 text-xs">
          <Link
            href="/"
            className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium inline-flex items-center justify-between"
          >
            <span>{t.openStorefront}</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
          </Link>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="min-h-[40px] px-3 py-2 rounded-xl text-slate-600 hover:bg-red-50 hover:text-red-700 font-medium inline-flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>
              {t.signOut} ({user.username})
            </span>
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Out Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            onClick={() => setMobileNavOpen(false)}
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px]"
          />
          <div className="relative z-10 w-72 max-w-[85vw] bg-white h-full shadow-2xl flex flex-col">
            <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between gap-2">
              {state?.brand ? (
                <BrandLogo
                  brandName={state.brand.brandName}
                  brandNameEn={t.brandAdmin}
                  logoUrl={state.brand.logoUrl}
                  accentColor={state.brand.accentColor}
                  size="sm"
                  showSubtitle
                />
              ) : (
                <span className="font-bold text-slate-900 font-bn">ঘরোয়া {t.brandAdmin}</span>
              )}
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation"
                className="w-10 h-10 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="p-3 flex-1 overflow-y-auto space-y-1">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id)}
                    className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-between gap-2 cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      {item.icon}
                      <span>{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span className="font-mono px-2 py-0.5 rounded-md text-xs bg-amber-500 text-slate-950">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="p-4 border-t border-slate-200 space-y-2 text-xs">
              <Link
                href="/"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-slate-800 font-semibold flex items-center justify-between"
              >
                <span>{t.openStorefront}</span>
                <ExternalLink className="w-4 h-4 text-slate-400" />
              </Link>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-red-50 text-red-700 font-semibold flex items-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>
                  {t.signOut} ({user.username})
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-0">
        <MapsQuotaBanner />
        {/* Top Compact Mobile App Header Bar (56px mobile, 64px desktop) */}
        <header className="h-14 lg:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-2 sticky top-0 z-20 print:hidden">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="lg:hidden w-10 h-10 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-700 shrink-0 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="text-sm font-medium text-slate-600 truncate">
              <span className="hidden sm:inline text-slate-400">Admin / </span>
              <span className="text-slate-900 font-bold">
                {navItems.find((n) => n.id === activeTab)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Admin Language Toggle (Default EN -> Switch BN) */}
            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'en' ? 'bn' : 'en'))}
              aria-label="Switch admin language"
              className="min-h-[38px] px-2.5 sm:px-3 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-amber-700" />
              <span>{lang === 'en' ? 'বাংলা' : 'EN'}</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                if (browserAlertsOn) {
                  setAdminAlertsStorage(false);
                  return;
                }
                if (!isNotificationSupported()) return;
                const perm = await requestBrowserNotificationPermission();
                if (perm === 'granted') {
                  setAdminAlertsStorage(true);
                  void sendBrowserNotification({
                    title: 'Ghoroa Admin · Live Order Alerts On',
                    body: 'You will get notified immediately when new orders arrive.',
                    tag: 'ghoroa-admin-alerts-on',
                    url: '/admin',
                  });
                } else {
                  setAdminAlertsStorage(false);
                }
              }}
              aria-label="Toggle browser order alerts"
              title={browserAlertsOn ? 'Live browser alerts ON' : 'Enable browser alerts for new orders'}
              className={`min-h-[38px] px-2.5 rounded-xl border flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                browserAlertsOn
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {browserAlertsOn ? (
                <BellRing className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <BellOff className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span className="hidden md:inline">
                {browserAlertsOn ? 'Push On' : 'Push Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void fetchState(token)}
              aria-label="Refresh dashboard"
              className="w-9 h-9 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-600 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifs((v) => !v)}
                aria-label="Notifications"
                className="min-h-[38px] px-2.5 sm:px-3 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="font-mono tabular-nums text-amber-800">{unreadCount}</span>
                )}
              </button>

              {showNotifs && state && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white border border-slate-200 rounded-2xl shadow-lg overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">{t.alerts}</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => runAction('mark_notifications_read', {})}
                        className="text-[11px] text-amber-800 font-medium cursor-pointer"
                      >
                        {t.markAllRead}
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {state.notifications.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500 text-center">{t.noAlerts}</div>
                    ) : (
                      state.notifications.slice(0, 8).map((n) => (
                        <div
                          key={n.id}
                          className={`p-3 text-xs ${
                            n.read ? 'bg-white text-slate-500' : 'bg-amber-50/60 text-slate-800'
                          }`}
                        >
                          <div className="font-semibold text-slate-900">{n.title}</div>
                          <p className="mt-0.5 text-[11px] leading-relaxed">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Toast Banner */}
        {toast && (
          <div className="px-4 sm:px-6 pt-4 print:hidden">
            <div
              className={`p-3 rounded-xl border text-xs font-semibold ${
                toast.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {toast.text}
            </div>
          </div>
        )}

        {/* Active Tab Viewport */}
        <main className="p-4 sm:p-6 max-w-6xl w-full mx-auto">
          {!state ? (
            <div className="space-y-3">
              <div className="h-24 rounded-2xl bg-slate-200/70 animate-pulse" />
              <div className="h-44 rounded-2xl bg-slate-200/70 animate-pulse" />
            </div>
          ) : (
            <>
              {activeTab === 'orders' && (
                <OrdersQueueTab
                  state={state}
                  canManage={canManage}
                  busy={busy}
                  lang={lang}
                  onRunAction={runAction}
                  onOpenCustomer={(phone) => setSelectedCustomerPhone(phone)}
                  onOpenRiderProfile={(riderId) => setSelectedRiderId(riderId)}
                />
              )}
              {activeTab === 'slots_zones' && (
                <SlotsZonesTab
                  slots={state.slots}
                  zones={state.zones}
                  menuItems={state.menuItems}
                  canEdit={canManage}
                  busy={busy}
                  lang={lang}
                  onRunAction={runAction}
                />
              )}
              {activeTab === 'kitchen' && (
                <KitchenBatchTab
                  state={state}
                  canManage={canManage}
                  busy={busy}
                  lang={lang}
                  onRunAction={runAction}
                />
              )}
              {activeTab === 'menu' && (
                <MenuEditorTab
                  menuItems={state.menuItems}
                  categories={state.categories}
                  slots={state.slots}
                  authToken={token}
                  canEdit={canManage}
                  busy={busy}
                  lang={lang}
                  onRunAction={runAction}
                />
              )}
              {activeTab === 'customers' && (
                <CustomersCrmTab
                  state={state}
                  lang={lang}
                  onOpenCustomer={(phone) => setSelectedCustomerPhone(phone)}
                />
              )}
              {activeTab === 'accounts' && (
                <DailyAccountsTab
                  state={state}
                  mapsApiKey={mapsApiKey}
                  canManage={canManage}
                  busy={busy}
                  lang={lang}
                  onRunAction={runAction}
                  onOpenRiderProfile={(riderId) => setSelectedRiderId(riderId)}
                />
              )}
              {activeTab === 'hero_brand' && (
                <HeroBrandTab
                  brand={state.brand}
                  authToken={token}
                  canEdit={canManage}
                  busy={busy}
                  lang={lang}
                  onRunAction={runAction}
                  onStateRestored={(next) => setState(next)}
                />
              )}
              {activeTab === 'setup' && user.role === 'owner' && (
                <SetupIntegrationsTab
                  authToken={token}
                  mapsApiKey={mapsApiKey}
                  lang={lang}
                  onJumpToTab={(tab) => selectTab(tab)}
                  onSetupChanged={() => {
                    void fetchState(token);
                    router.refresh();
                  }}
                />
              )}
            </>
          )}
        </main>

        {/* Mobile App-Style Fixed 5-Tab Bottom Bar */}
        <nav
          aria-label="Mobile admin navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-[62px] bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 px-0.5 pb-[env(safe-area-inset-bottom)] print:hidden"
        >
          {(
            [
              { id: 'orders' as const, label: lang === 'bn' ? 'অর্ডার' : 'Orders', icon: ShoppingBag, badge: pendingOrdersCount },
              { id: 'kitchen' as const, label: lang === 'bn' ? 'কিচেন' : 'Kitchen', icon: ChefHat, badge: 0 },
              { id: 'menu' as const, label: lang === 'bn' ? 'মেনু' : 'Menu', icon: UtensilsCrossed, badge: 0 },
              { id: 'accounts' as const, label: lang === 'bn' ? 'হিসাব' : 'Riders', icon: Wallet, badge: 0 },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
                  active ? 'text-amber-800' : 'text-slate-500'
                }`}
              >
                <span className="relative">
                  <Icon className="w-4 h-4" />
                  {item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-700 text-white text-[9px] font-mono flex items-center justify-center">
                      {item.badge}
                    </span>
                  )}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
              ['slots_zones', 'customers', 'hero_brand', 'setup'].includes(activeTab)
                ? 'text-amber-800'
                : 'text-slate-500'
            }`}
          >
            <Menu className="w-4 h-4" />
            <span>{lang === 'bn' ? 'আরও' : 'More'}</span>
          </button>
        </nav>
      </div>

      {/* Unified One-Click Customer Profile Popup Modal */}
      {selectedCustomer && state && (
        <CustomerProfileModal
          key={selectedCustomer.phone}
          customer={selectedCustomer}
          orders={state.orders}
          zones={state.zones}
          canManage={canManage}
          busy={busy}
          lang={lang}
          onClose={() => setSelectedCustomerPhone(null)}
          onRunAction={runAction}
        />
      )}

      {/* Unified One-Click Rider Profile, Live GPS, Activity Log & Settlement Proof Modal */}
      {selectedRider && state && (
        <RiderProfileModal
          key={selectedRider.id}
          rider={selectedRider}
          orders={state.orders}
          activityLogs={state.riderActivityLogs || []}
          settlements={state.riderSettlements || []}
          zones={state.zones}
          mapsApiKey={mapsApiKey}
          kitchenLat={state.brand.baseLat}
          kitchenLng={state.brand.baseLng}
          canManage={canManage}
          busy={busy}
          lang={lang}
          onClose={() => setSelectedRiderId(null)}
          onRunAction={runAction}
        />
      )}
    </div>
  );
}
