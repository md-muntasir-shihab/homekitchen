'use client';

import React, { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore } from 'react';
import { calculateLinearUnitPrice, normalizeStepQuantity } from '@/lib/numerals';
import type { MenuItem } from '@/lib/types';
import type { CartLine } from './CartDrawer';

const CART_STORAGE_KEY = 'ghoroa_cart_v1';

interface PersistedCartState {
  items: CartLine[];
  selectedSlotId: string;
}

const SERVER_CART_SNAPSHOT: PersistedCartState = {
  items: [],
  selectedSlotId: '',
};

let memoryState: PersistedCartState | null = null;
let storageBound = false;
const listeners = new Set<() => void>();

function readStorage(): PersistedCartState {
  if (typeof window === 'undefined') return SERVER_CART_SNAPSHOT;
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return SERVER_CART_SNAPSHOT;
    const parsed = JSON.parse(raw) as Partial<PersistedCartState>;
    const items = Array.isArray(parsed.items)
      ? parsed.items.filter(
          (l): l is CartLine =>
            Boolean(l) &&
            typeof l.key === 'string' &&
            Boolean(l.menuItem) &&
            typeof l.menuItem.id === 'string' &&
            typeof l.portion === 'number' &&
            typeof l.quantity === 'number'
        )
      : [];
    const selectedSlotId =
      typeof parsed.selectedSlotId === 'string' ? parsed.selectedSlotId : '';
    return { items, selectedSlotId };
  } catch {
    return SERVER_CART_SNAPSHOT;
  }
}

function emitChange() {
  listeners.forEach((listener) => listener());
}

function writeStorage(next: PersistedCartState) {
  memoryState = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore private browsing quota errors
    }
  }
  emitChange();
}

function ensureStorageListener() {
  if (storageBound || typeof window === 'undefined') return;
  storageBound = true;
  window.addEventListener('storage', (e) => {
    if (e.key === CART_STORAGE_KEY) {
      memoryState = readStorage();
      emitChange();
    }
  });
}

function subscribeCart(callback: () => void) {
  ensureStorageListener();
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

function getCartSnapshot(): PersistedCartState {
  ensureStorageListener();
  if (memoryState === null) {
    memoryState = readStorage();
  }
  return memoryState;
}

function getCartServerSnapshot(): PersistedCartState {
  return SERVER_CART_SNAPSHOT;
}

export interface CartContextValue {
  cart: CartLine[];
  selectedSlotId: string;
  cartOpen: boolean;
  setCartOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSelectedSlotId: (slotId: string) => void;
  addToCart: (menuItem: MenuItem, portion: number) => void;
  updatePortion: (key: string, nextPortion: number) => void;
  removeLine: (key: string) => void;
  clearCart: () => void;
  getSyncedCart: (menuItems: MenuItem[]) => CartLine[];
  cartCount: number;
  cartSubtotal: number;
  addPulse: number;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const persisted = useSyncExternalStore(
    subscribeCart,
    getCartSnapshot,
    getCartServerSnapshot
  );
  const [cartOpen, setCartOpen] = useState(false);
  const [addPulse, setAddPulse] = useState(0);

  const setSelectedSlotId = useCallback((slotId: string) => {
    const current = getCartSnapshot();
    if (current.selectedSlotId === slotId) return;
    writeStorage({ ...current, selectedSlotId: slotId });
  }, []);

  const addToCart = useCallback((menuItem: MenuItem, portion: number) => {
    const current = getCartSnapshot();
    const allowHalf = Boolean(menuItem.allowHalfStep);
    const minQty = allowHalf
      ? Math.max(0.5, menuItem.minQuantity || 0.5)
      : Math.max(1, Math.ceil(menuItem.minQuantity || 1));
    const maxQty = Math.max(minQty, menuItem.maxQuantity || 10);

    const idx = current.items.findIndex((line) => line.menuItem.id === menuItem.id);
    let nextItems: CartLine[];
    if (idx >= 0) {
      nextItems = [...current.items];
      const combined = normalizeStepQuantity(
        nextItems[idx].portion + portion,
        allowHalf,
        minQty,
        maxQty
      );
      nextItems[idx] = { ...nextItems[idx], menuItem, portion: combined };
    } else {
      nextItems = [
        ...current.items,
        {
          key: menuItem.id,
          menuItem,
          portion: normalizeStepQuantity(portion, allowHalf, minQty, maxQty),
          quantity: 1,
        },
      ];
    }
    writeStorage({ ...current, items: nextItems });
    setAddPulse((n) => n + 1);
  }, []);

  const updatePortion = useCallback((key: string, nextPortion: number) => {
    const current = getCartSnapshot();
    const nextItems = current.items.map((line) =>
      line.key === key ? { ...line, portion: nextPortion } : line
    );
    writeStorage({ ...current, items: nextItems });
  }, []);

  const removeLine = useCallback((key: string) => {
    const current = getCartSnapshot();
    const nextItems = current.items.filter((line) => line.key !== key);
    writeStorage({ ...current, items: nextItems });
  }, []);

  const clearCart = useCallback(() => {
    const current = getCartSnapshot();
    if (current.items.length === 0) return;
    writeStorage({ ...current, items: [] });
  }, []);

  const getSyncedCart = useCallback(
    (menuItems: MenuItem[]): CartLine[] => {
      if (!menuItems.length) return persisted.items;
      return persisted.items
        .map((line) => {
          const freshItem = menuItems.find((m) => m.id === line.menuItem.id);
          if (!freshItem) return null;
          const safePortion = normalizeStepQuantity(
            line.portion,
            Boolean(freshItem.allowHalfStep),
            freshItem.allowHalfStep ? 0.5 : 1,
            freshItem.maxQuantity || 10
          );
          return { ...line, menuItem: freshItem, portion: safePortion };
        })
        .filter((l): l is CartLine => l !== null);
    },
    [persisted.items]
  );

  const summary = useMemo(() => {
    const count = persisted.items.length;
    const subtotal = persisted.items.reduce(
      (sum, line) =>
        sum +
        calculateLinearUnitPrice(line.menuItem.baseUnitPrice, line.portion) *
          line.quantity,
      0
    );
    return { count, subtotal };
  }, [persisted.items]);

  const value = useMemo<CartContextValue>(
    () => ({
      cart: persisted.items,
      selectedSlotId: persisted.selectedSlotId,
      cartOpen,
      setCartOpen,
      setSelectedSlotId,
      addToCart,
      updatePortion,
      removeLine,
      clearCart,
      getSyncedCart,
      cartCount: summary.count,
      cartSubtotal: summary.subtotal,
      addPulse,
    }),
    [
      persisted.items,
      persisted.selectedSlotId,
      cartOpen,
      setSelectedSlotId,
      addToCart,
      updatePortion,
      removeLine,
      clearCart,
      getSyncedCart,
      summary.count,
      summary.subtotal,
      addPulse,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return ctx;
}
