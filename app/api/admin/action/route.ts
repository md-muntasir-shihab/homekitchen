import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { hashPassword } from '@/lib/server/auth';
import { requireStaffSession, sanitizeStoreForAdmin } from '@/lib/server/guards';
import {
  buildVariantsFromBase,
  getStore,
  persistStore,
  pushAuditLog,
  pushNotification,
  pushRiderActivity,
  ensureStoreLoaded,
} from '@/lib/server/store';
import {
  normalizeBdPhone,
  normalizeStepQuantity,
  parseBanglaInt,
  sanitizeImageUrl,
} from '@/lib/numerals';
import type {
  AddOnItem,
  AdvanceRuleMode,
  ExpenseCategory,
  KitchenIngredientRule,
  KitchenIngredientUnit,
  MealType,
  MenuCategory,
  MenuItem,
  MenuUnitType,
  OrderStatus,
  PaymentStatus,
  PromoCode,
  PromoDiscountType,
  RiceModifier,
  RiskLevel,
  SettlementPaymentMethod,
  SlotStatus,
} from '@/lib/types';

export const dynamic = 'force-dynamic';

const VALID_PAYMENT_METHODS: SettlementPaymentMethod[] = [
  'cash',
  'bkash',
  'nagad',
  'rocket',
  'bank',
];

const VALID_ORDER_STATUSES: OrderStatus[] = [
  'pending',
  'approved',
  'packed',
  'out_for_delivery',
  'delivered',
  'unreachable',
  'returned',
  'cancelled',
  'rejected',
];

const VALID_PAYMENT_STATUSES: PaymentStatus[] = [
  'cod_only',
  'pending_verify',
  'verified',
  'flagged_fake',
];

const VALID_RISK_LEVELS: RiskLevel[] = ['new', 'trusted', 'medium', 'high', 'blacklisted'];
const VALID_UNIT_TYPES: MenuUnitType[] = ['piece', 'plate', 'bowl', 'box'];
const VALID_INGREDIENT_UNITS: KitchenIngredientUnit[] = ['g', 'kg', 'ml', 'L', 'pcs'];
const VALID_SLOT_STATUSES: SlotStatus[] = ['open', 'paused', 'closed'];
const VALID_MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'snacks', 'dinner', 'sehri', 'feast'];
const VALID_EXPENSE_CATS: ExpenseCategory[] = ['bazaar', 'packaging', 'gas', 'rider', 'other'];
const VALID_ADVANCE_MODES: AdvanceRuleMode[] = [
  'cod_only',
  'fixed',
  'threshold_fixed',
  'threshold_percent',
];

function formatTime24To12(hhmm: string): string {
  const parts = hhmm.split(':');
  if (parts.length !== 2) return hhmm;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

function slugifyCategory(input: string): string {
  const base = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  return base || `cat_${crypto.randomBytes(2).toString('hex')}`;
}

function toDhakaDateStr(isoOrDate: string | Date): string {
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export async function POST(req: Request) {
  await ensureStoreLoaded();
  const auth = await requireStaffSession(req);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const action = String(body.action || '').trim();
    const payload = body.payload || {};
    const store = getStore();
    const actor = auth.session;

    const isOwnerOrManager = actor.role === 'owner' || actor.role === 'manager';

    switch (action) {
      case 'update_brand_hero': {
        if (!isOwnerOrManager) {
          return NextResponse.json({ error: 'Only Owner or Manager can edit brand & hero settings.' }, { status: 403 });
        }
        const b = store.brand;
        if (typeof payload.brandName === 'string' && payload.brandName.trim()) {
          b.brandName = payload.brandName.trim().slice(0, 60);
        }
        if (typeof payload.brandNameEn === 'string' && payload.brandNameEn.trim()) {
          b.brandNameEn = payload.brandNameEn.trim().slice(0, 60);
        }
        if (typeof payload.tagline === 'string') {
          b.tagline = payload.tagline.trim().slice(0, 140);
        }
        if (typeof payload.helpline === 'string' && payload.helpline.trim()) {
          b.helpline = payload.helpline.trim().slice(0, 30);
        }
        if (typeof payload.announcement === 'string') {
          b.announcement = payload.announcement.trim().slice(0, 220);
        }
        if (typeof payload.announcementEn === 'string') {
          b.announcementEn = payload.announcementEn.trim().slice(0, 220);
        }
        if (typeof payload.logoUrl === 'string') {
          if (payload.logoUrl.trim() === '') {
            b.logoUrl = '';
          } else {
            const safeLogo = sanitizeImageUrl(payload.logoUrl);
            if (safeLogo) b.logoUrl = safeLogo;
          }
        }
        if (typeof payload.campusName === 'string' && payload.campusName.trim()) {
          b.campusName = payload.campusName.trim().slice(0, 100);
        }
        if (typeof payload.accentColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(payload.accentColor.trim())) {
          b.accentColor = payload.accentColor.trim();
        }

        if (payload.hero && typeof payload.hero === 'object') {
          const h = payload.hero;
          if (typeof h.eyebrow === 'string') b.hero.eyebrow = h.eyebrow.trim().slice(0, 80);
          if (typeof h.eyebrowBn === 'string') b.hero.eyebrowBn = h.eyebrowBn.trim().slice(0, 80);
          if (typeof h.headline === 'string' && h.headline.trim()) {
            b.hero.headline = h.headline.trim().slice(0, 120);
          }
          if (typeof h.headlineBn === 'string') {
            b.hero.headlineBn = h.headlineBn.trim().slice(0, 120);
          }
          if (typeof h.subheadline === 'string') {
            b.hero.subheadline = h.subheadline.trim().slice(0, 260);
          }
          if (typeof h.subheadlineBn === 'string') {
            b.hero.subheadlineBn = h.subheadlineBn.trim().slice(0, 260);
          }
          if (typeof h.ctaLabel === 'string' && h.ctaLabel.trim()) {
            b.hero.ctaLabel = h.ctaLabel.trim().slice(0, 40);
          }
          if (typeof h.ctaLabelBn === 'string') {
            b.hero.ctaLabelBn = h.ctaLabelBn.trim().slice(0, 40);
          }
          if (typeof h.secondaryCtaLabel === 'string') {
            b.hero.secondaryCtaLabel = h.secondaryCtaLabel.trim().slice(0, 40);
          }
          if (typeof h.highlightNote === 'string') {
            b.hero.highlightNote = h.highlightNote.trim().slice(0, 140);
          }
          if (typeof h.highlightNoteBn === 'string') {
            b.hero.highlightNoteBn = h.highlightNoteBn.trim().slice(0, 140);
          }
          if (typeof h.imageUrl === 'string') {
            const safeUrl = sanitizeImageUrl(h.imageUrl);
            if (safeUrl || h.imageUrl.trim() === '') {
              b.hero.imageUrl = safeUrl || '/images/hero_bangladeshi_feast.jpg';
            }
          }
        }

        if (payload.story && typeof payload.story === 'object') {
          const st = payload.story as Record<string, unknown>;
          const prev = b.story;
          const cleanStr = (v: unknown, fallback: string, max: number) =>
            typeof v === 'string' ? v.trim().slice(0, max) : fallback;
          const cleanArr = (v: unknown, fallback: string[]) =>
            Array.isArray(v)
              ? v
                  .map((p) => String(p || '').trim().slice(0, 600))
                  .filter(Boolean)
                  .slice(0, 6)
              : fallback;
          const cleanHighlights = Array.isArray(st.highlights)
            ? st.highlights
                .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
                .slice(0, 4)
                .map((x) => ({
                  titleEn: String(x.titleEn || '').trim().slice(0, 80),
                  titleBn: String(x.titleBn || x.titleEn || '').trim().slice(0, 80),
                  descriptionEn: String(x.descriptionEn || '').trim().slice(0, 240),
                  descriptionBn: String(x.descriptionBn || x.descriptionEn || '').trim().slice(0, 240),
                }))
                .filter((x) => x.titleEn || x.titleBn)
            : prev?.highlights || [];

          const rawStoryImg = typeof st.imageUrl === 'string' ? st.imageUrl : '';
          const safeStoryImg = rawStoryImg ? sanitizeImageUrl(rawStoryImg) : '';

          b.story = {
            eyebrowEn: cleanStr(st.eyebrowEn, prev?.eyebrowEn || 'Our Kitchen Story', 80),
            eyebrowBn: cleanStr(st.eyebrowBn, prev?.eyebrowBn || 'আমাদের গল্প', 80),
            headlineEn: cleanStr(st.headlineEn, prev?.headlineEn || '', 160),
            headlineBn: cleanStr(st.headlineBn, prev?.headlineBn || '', 160),
            subtitleEn: cleanStr(st.subtitleEn, prev?.subtitleEn || '', 320),
            subtitleBn: cleanStr(st.subtitleBn, prev?.subtitleBn || '', 320),
            imageUrl: safeStoryImg || prev?.imageUrl || '/images/hero_bangladeshi_feast.jpg',
            paragraphsEn: cleanArr(st.paragraphsEn, prev?.paragraphsEn || []),
            paragraphsBn: cleanArr(st.paragraphsBn, prev?.paragraphsBn || []),
            highlights: cleanHighlights,
            kitchenNoteEn: cleanStr(st.kitchenNoteEn, prev?.kitchenNoteEn || '', 220),
            kitchenNoteBn: cleanStr(st.kitchenNoteBn, prev?.kitchenNoteBn || '', 220),
            founderSignoffEn: cleanStr(st.founderSignoffEn, prev?.founderSignoffEn || 'Team Ghoroa Kitchen', 80),
            founderSignoffBn: cleanStr(st.founderSignoffBn, prev?.founderSignoffBn || 'টিম ঘরোয়া কিচেন', 80),
          };
        }

        if (Array.isArray(payload.mfsAccounts)) {
          b.mfsAccounts = payload.mfsAccounts
            .filter((acc: unknown) => acc && typeof acc === 'object')
            .slice(0, 5)
            .map((acc: Record<string, unknown>) => ({
              provider:
                acc.provider === 'nagad' || acc.provider === 'rocket' ? acc.provider : 'bkash',
              label: String(acc.label || 'bKash').trim().slice(0, 30),
              number: normalizeBdPhone(String(acc.number || '')) || String(acc.number || '').trim().slice(0, 20),
              accountType: acc.accountType === 'Merchant' ? 'Merchant' : 'Personal',
              active: Boolean(acc.active),
            }));
        }

        if (payload.advancePolicy && typeof payload.advancePolicy === 'object') {
          const ap = payload.advancePolicy;
          if (VALID_ADVANCE_MODES.includes(ap.mode)) {
            b.advancePolicy.mode = ap.mode;
          }
          if (ap.thresholdAmount !== undefined) {
            b.advancePolicy.thresholdAmount = Math.max(0, parseBanglaInt(ap.thresholdAmount, 300));
          }
          if (ap.fixedAdvance !== undefined) {
            b.advancePolicy.fixedAdvance = Math.max(0, parseBanglaInt(ap.fixedAdvance, 50));
          }
          if (ap.percentAdvance !== undefined) {
            b.advancePolicy.percentAdvance = Math.min(100, Math.max(0, parseBanglaInt(ap.percentAdvance, 25)));
          }
        }

        b.updatedAt = new Date().toISOString();
        pushAuditLog(store, {
          actorName: actor.name,
          actorRole: actor.role,
          action: 'UPDATE_BRAND_HERO',
          targetType: 'brand',
          targetId: 'brand-config',
          details: 'Updated storefront brand identity, hero banner, MFS accounts, or advance policy.',
        });
        await persistStore('brand_updated');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store) });
      }

      case 'upsert_menu_item': {
        if (!isOwnerOrManager) {
          return NextResponse.json({ error: 'Only Owner or Manager can edit menu items.' }, { status: 403 });
        }
        const nameEn = String(payload.nameEn || '').trim().slice(0, 90);
        const nameBn = String(payload.nameBn || '').trim().slice(0, 90);
        if (!nameEn) {
          return NextResponse.json({ error: 'Dish English name is required.' }, { status: 400 });
        }

        const unitType: MenuUnitType = VALID_UNIT_TYPES.includes(payload.unitType)
          ? payload.unitType
          : 'piece';
        const allowHalfStep = payload.allowHalfStep !== false;
        const baseUnitPrice = Math.max(5, parseBanglaInt(payload.baseUnitPrice, 100));
        const minFloor = allowHalfStep ? 0.5 : 1;
        const minQuantity = normalizeStepQuantity(
          Number(payload.minQuantity) || minFloor,
          allowHalfStep,
          minFloor,
          10
        );
        const maxQuantity = normalizeStepQuantity(
          Math.max(minQuantity, Number(payload.maxQuantity) || 10),
          allowHalfStep,
          minQuantity,
          20
        );

        const defaultRecommended = allowHalfStep ? [0.5, 1, 1.5, 2] : [1, 2, 3];
        const rawRecommended: number[] = Array.isArray(payload.recommendedAmounts)
          ? payload.recommendedAmounts
              .map((v: unknown) =>
                normalizeStepQuantity(Number(v) || 0, allowHalfStep, minQuantity, maxQuantity)
              )
              .filter((v: number) => Number.isFinite(v) && v >= minQuantity && v <= maxQuantity)
          : defaultRecommended;

        const recommendedAmounts = Array.from(new Set(rawRecommended)).sort((a, b) => a - b);
        const safeRecommended =
          recommendedAmounts.length > 0 ? recommendedAmounts : defaultRecommended;

        const photoUrl = sanitizeImageUrl(String(payload.photoUrl || ''));
        const requestedCategory = String(payload.category || '').trim().toLowerCase();
        const validCategorySlugs = new Set(store.categories.map((c) => c.slug));
        const category: MenuCategory = validCategorySlugs.has(requestedCategory)
          ? requestedCategory
          : store.categories[0]?.slug || 'chicken';

        const slotIds: string[] = Array.isArray(payload.slotIds)
          ? payload.slotIds
              .map((s: unknown) => String(s))
              .filter((id: string) => store.slots.some((sl) => sl.id === id))
          : store.slots.map((s) => s.id);

        const existingIdx = payload.id
          ? store.menuItems.findIndex((m) => m.id === String(payload.id))
          : -1;
        const existing = existingIdx >= 0 ? store.menuItems[existingIdx] : null;

        const riceModifiers: RiceModifier[] = Array.isArray(payload.riceModifiers)
          ? payload.riceModifiers.slice(0, 6).map((r: Record<string, unknown>, idx: number) => ({
              id: String(r.id || `rice-${idx}`),
              labelEn: String(r.labelEn || 'Full Rice').trim().slice(0, 40),
              labelBn: String(r.labelBn || 'ফুল ভাত').trim().slice(0, 40),
              priceDelta: Math.round(Number(r.priceDelta) || 0),
              riceGrams: Math.max(0, parseBanglaInt(r.riceGrams as number, 140)),
              enabled: r.enabled !== false,
            }))
          : existing?.riceModifiers || [];

        const addOns: AddOnItem[] = Array.isArray(payload.addOns)
          ? payload.addOns.slice(0, 8).map((a: Record<string, unknown>, idx: number) => ({
              id: String(a.id || `addon-${idx}`),
              labelEn: String(a.labelEn || 'Add-on').trim().slice(0, 40),
              labelBn: String(a.labelBn || 'এক্সট্রা').trim().slice(0, 40),
              price: Math.max(0, parseBanglaInt(a.price as number, 15)),
              enabled: a.enabled !== false,
            }))
          : existing?.addOns || [];

        const item: MenuItem = {
          id: existing ? existing.id : `item-${crypto.randomBytes(4).toString('hex')}`,
          slotIds,
          nameEn,
          nameBn: nameBn || nameEn,
          description: String(payload.description || '').trim().slice(0, 260),
          descriptionBn:
            typeof payload.descriptionBn === 'string'
              ? payload.descriptionBn.trim().slice(0, 260)
              : existing?.descriptionBn,
          category,
          photoUrl,
          unitType,
          baseUnitPrice,
          unitCost:
            payload.unitCost === '' || payload.unitCost === null
              ? undefined
              : payload.unitCost !== undefined
                ? Math.max(0, parseBanglaInt(payload.unitCost, 0))
                : existing?.unitCost,
          allowHalfStep,
          step: allowHalfStep ? 0.5 : 1,
          minQuantity,
          maxQuantity,
          recommendedAmounts: safeRecommended,
          packagingFee: Math.max(0, parseBanglaInt(payload.packagingFee, 5)),
          mandatoryAdvance: Boolean(payload.mandatoryAdvance),
          mandatoryAdvanceAmount: Math.max(0, parseBanglaInt(payload.mandatoryAdvanceAmount, 50)),
          active: payload.active !== false,
          variants: buildVariantsFromBase(
            baseUnitPrice,
            unitType,
            safeRecommended,
            allowHalfStep,
            safeRecommended.includes(1) ? 1 : safeRecommended[0]
          ),
          riceModifiers,
          addOns,
        };

        if (existingIdx >= 0) {
          store.menuItems[existingIdx] = item;
        } else {
          store.menuItems.unshift(item);
        }

        pushAuditLog(store, {
          actorName: actor.name,
          actorRole: actor.role,
          action: existing ? 'UPDATE_MENU_ITEM' : 'CREATE_MENU_ITEM',
          targetType: 'menu',
          targetId: item.id,
          details: `${existing ? 'Updated' : 'Created'} "${item.nameEn}" (৳${item.baseUnitPrice}/${item.unitType}, ${allowHalfStep ? '0.5-step ON' : 'whole-unit only'}).`,
        });
        await persistStore('menu_updated');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store), item });
      }

      case 'delete_menu_item': {
        if (!isOwnerOrManager) {
          return NextResponse.json({ error: 'Only Owner or Manager can delete menu items.' }, { status: 403 });
        }
        const id = String(payload.id || '');
        const existing = store.menuItems.find((m) => m.id === id);
        if (!existing) {
          return NextResponse.json({ error: 'Menu item not found.' }, { status: 404 });
        }
        store.menuItems = store.menuItems.filter((m) => m.id !== id);
        pushAuditLog(store, {
          actorName: actor.name,
          actorRole: actor.role,
          action: 'DELETE_MENU_ITEM',
          targetType: 'menu',
          targetId: id,
          details: `Removed dish "${existing.nameEn}".`,
        });
        await persistStore('menu_updated');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store) });
      }

      case 'update_menu_cost': {
        if (!isOwnerOrManager) {
          return NextResponse.json({ error: 'Only Owner or Manager can update dish costs.' }, { status: 403 });
        }
        const id = String(payload.id || '');
        const dish = store.menuItems.find((m) => m.id === id);
        if (!dish) {
          return NextResponse.json({ error: 'Menu item not found.' }, { status: 404 });
        }
        const nextCost =
          payload.unitCost === '' || payload.unitCost === null || payload.unitCost === undefined
            ? undefined
            : Math.max(0, parseBanglaInt(payload.unitCost, 0));
        dish.unitCost = nextCost;
        pushAuditLog(store, {
          actorName: actor.name,
          actorRole: actor.role,
          action: 'UPDATE_MENU_COST',
          targetType: 'menu',
          targetId: dish.id,
          details: `Updated unit cost for "${dish.nameEn}" to ${nextCost !== undefined ? `৳${nextCost}` : 'unset'}.`,
        });
        await persistStore('menu_updated');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store), item: dish });
      }

      case 'upsert_category': {
        if (!isOwnerOrManager) {
          return NextResponse.json({ error: 'Only Owner or Manager can manage categories.' }, { status: 403 });
        }
        const nameEn = String(payload.nameEn || '').trim().slice(0, 40);
        const nameBn = String(payload.nameBn || '').trim().slice(0, 40);
        if (!nameEn) {
          return NextResponse.json({ error: 'Category English name is required.' }, { status: 400 });
        }

        const existingIdx = payload.id
          ? store.categories.findIndex((c) => c.id === String(payload.id))
          : -1;

        if (existingIdx >= 0) {
          const cat = store.categories[existingIdx];
          cat.nameEn = nameEn;
          cat.nameBn = nameBn || nameEn;
          if (payload.sortOrder !== undefined) {
            cat.sortOrder = Math.max(1, parseBanglaInt(payload.sortOrder, cat.sortOrder));
          }
          if (typeof payload.active === 'boolean') {
            cat.active = payload.active;
          }
          pushAuditLog(store, {
            actorName: actor.name,
            actorRole: actor.role,
            action: 'UPDATE_CATEGORY',
            targetType: 'category',
            targetId: cat.slug,
            details: `Updated category "${cat.nameEn}" (${cat.nameBn}).`,
          });
        } else {
          let slug = slugifyCategory(String(payload.slug || nameEn));
          if (store.categories.some((c) => c.slug === slug)) {
            slug = `${slug}_${crypto.randomBytes(2).toString('hex')}`;
          }
          const maxOrder = store.categories.reduce((m, c) => Math.max(m, c.sortOrder), 0);
          store.categories.push({
            id: `cat-${crypto.randomBytes(3).toString('hex')}`,
            slug,
            nameEn,
            nameBn: nameBn || nameEn,
            sortOrder: payload.sortOrder !== undefined ? Math.max(1, parseBanglaInt(payload.sortOrder, maxOrder + 1)) : maxOrder + 1,
            active: true,
          });
          pushAuditLog(store, {
            actorName: actor.name,
            actorRole: actor.role,
            action: 'CREATE_CATEGORY',
            targetType: 'category',
            targetId: slug,
            details: `Created custom category "${nameEn}" (${nameBn || nameEn}).`,
          });
        }

        store.categories.sort((a, b) => a.sortOrder - b.sortOrder);
        await persistStore('category_updated');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store) });
      }

      case 'delete_category': {
        if (!isOwnerOrManager) {
          return NextResponse.json({ error: 'Only Owner or Manager can delete categories.' }, { status: 403 });
        }
        const id = String(payload.id || '');
        const target = store.categories.find((c) => c.id === id);
        if (!target) {
          return NextResponse.json({ error: 'Category not found.' }, { status: 404 });
        }
        if (store.categories.length <= 1) {
          return NextResponse.json({ error: 'At least one menu category must remain.' }, { status: 400 });
        }
        store.categories = store.categories.filter((c) => c.id !== id);
        const fallbackSlug = store.categories[0].slug;
        for (const dish of store.menuItems) {
          if (dish.category === target.slug) {
            dish.category = fallbackSlug;
          }
        }
        pushAuditLog(store, {
          actorName: actor.name,
          actorRole: actor.role,
          action: 'DELETE_CATEGORY',
          targetType: 'category',
          targetId: target.slug,
          details: `Removed category "${target.nameEn}" and moved its dishes to "${fallbackSlug}".`,
        });
        await persistStore('category_updated');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store) });
      }

      case 'update_kitchen_formulas': {
        if (!isOwnerOrManager) {
          return NextResponse.json({ error: 'Only Owner or Manager can edit kitchen formulas.' }, { status: 403 });
        }
        const bufferPercent = Math.min(50, Math.max(0, parseBanglaInt(payload.bufferPercent, store.kitchenFormulas.bufferPercent)));
        const rawByDish = payload.byDish && typeof payload.byDish === 'object'
          ? (payload.byDish as Record<string, unknown>)
          : store.kitchenFormulas.byDish;

        const cleanByDish: Record<string, KitchenIngredientRule[]> = {};
        for (const [dishId, rules] of Object.entries(rawByDish)) {
          if (!Array.isArray(rules)) continue;
          const sanitized: KitchenIngredientRule[] = rules
            .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
            .slice(0, 12)
            .map((r, idx) => {
              const unit: KitchenIngredientUnit = VALID_INGREDIENT_UNITS.includes(
                r.unit as KitchenIngredientUnit
              )
                ? (r.unit as KitchenIngredientUnit)
                : 'g';
              const amt = Number(r.amountPerUnit);
              return {
                id: String(r.id || `ing-${dishId}-${idx}`),
                nameEn: String(r.nameEn || 'Ingredient').trim().slice(0, 50),
                nameBn: String(r.nameBn || r.nameEn || 'উপকরণ').trim().slice(0, 50),
                amountPerUnit: Number.isFinite(amt) && amt >= 0 ? Math.round(amt * 100) / 100 : 0,
                unit,
              };
            })
            .filter((r) => r.nameEn.length > 0 && r.amountPerUnit > 0);
          cleanByDish[dishId] = sanitized;
        }

        store.kitchenFormulas = {
          bufferPercent,
          byDish: cleanByDish,
        };
        pushAuditLog(store, {
          actorName: actor.name,
          actorRole: actor.role,
          action: 'UPDATE_KITCHEN_FORMULAS',
          targetType: 'kitchen',
          targetId: 'kitchen-formulas',
          details: `Updated kitchen cooking formulas (${Object.keys(cleanByDish).length} dishes, ${bufferPercent}% safety buffer).`,
        });
        await persistStore('kitchen_formulas_updated');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store) });
      }

      case 'upsert_slot': {
        if (!isOwnerOrManager) {
          return NextResponse.json({ error: 'Only Owner or Manager can edit meal slots.' }, { status: 403 });
        }
        const id = String(payload.id || '');
        const idx = id ? store.slots.findIndex((s) => s.id === id) : -1;
        const title = String(payload.title || '').trim().slice(0, 60);
        if (!title) {
          return NextResponse.json({ error: 'Slot title is required.' }, { status: 400 });
        }
        const status: SlotStatus = VALID_SLOT_STATUSES.includes(payload.status) ? payload.status : 'open';
        const mealType: MealType = VALID_MEAL_TYPES.includes(payload.mealType) ? payload.mealType : 'lunch';
        const maxCapacity = Math.max(5, Math.min(500, parseBanglaInt(payload.maxCapacity, 40)));
        const parsedCutoff =
          payload.cutoffIso && !Number.isNaN(new Date(payload.cutoffIso).getTime())
            ? new Date(payload.cutoffIso)
            : new Date(Date.now() + 180 * 60_000);
        const cutoffIso = parsedCutoff.toISOString();

        // Enforce strict post-cutoff reopen rule: cannot open a slot whose cutoff time is already in the past
        if (status === 'open' && parsedCutoff.getTime() <= Date.now()) {
          return NextResponse.json(
            { error: 'Please set a future cutoff time before opening this meal slot.' },
            { status: 400 }
          );
        }

        const deliveryStartTime =
          typeof payload.deliveryStartTime === 'string' && /^\d{2}:\d{2}$/.test(payload.deliveryStartTime)
            ? payload.deliveryStartTime
            : undefined;
        const deliveryEndTime =
          typeof payload.deliveryEndTime === 'string' && /^\d{2}:\d{2}$/.test(payload.deliveryEndTime)
            ? payload.deliveryEndTime
            : undefined;
        const computedWindow =
          deliveryStartTime && deliveryEndTime
            ? `${formatTime24To12(deliveryStartTime)} – ${formatTime24To12(deliveryEndTime)}`
            : String(payload.deliveryWindow || '').trim().slice(0, 60);

        const autoResetDaily =
          typeof payload.autoResetDaily === 'boolean' ? payload.autoResetDaily : undefined;
        const dailyCutoffTime =
          typeof payload.dailyCutoffTime === 'string' && /^\d{2}:\d{2}$/.test(payload.dailyCutoffTime)
            ? payload.dailyCutoffTime
            : undefined;
        const todayDhaka = toDhakaDateStr(new Date());

        let savedSlotId = id;
        if (idx >= 0) {
          const s = store.slots[idx];
          savedSlotId = s.id;
          s.title = title;
          s.titleBn = String(payload.titleBn || s.titleBn).trim().slice(0, 60);
          s.mealType = mealType;
          s.status = status;
          s.cutoffIso = cutoffIso;
          if (deliveryStartTime) s.deliveryStartTime = deliveryStartTime;
          if (deliveryEndTime) s.deliveryEndTime = deliveryEndTime;
          s.deliveryWindow = computedWindow || s.deliveryWindow;
          s.maxCapacity = maxCapacity;
          if (autoResetDaily !== undefined) s.autoResetDaily = autoResetDaily;
          if (dailyCutoffTime !== undefined) s.dailyCutoffTime = dailyCutoffTime;
          if (s.autoResetDaily && parsedCutoff.getTime() > Date.now()) {
            s.lastAutoResetDate = todayDhaka;
          }
          if (status === 'open') {
            s.closedByCutoff = false;
            s.cutoffExpiredAt = undefined;
          }
        } else {
          savedSlotId = `slot-${crypto.randomBytes(3).toString('hex')}`;
          store.slots.push({
            id: savedSlotId,
            title,
            titleBn: String(payload.titleBn || title).trim().slice(0, 60),
            mealType,
            status,
            cutoffIso,
            deliveryWindow: computedWindow || '1:00 PM – 2:00 PM',
            deliveryStartTime: deliveryStartTime || '13:00',
            deliveryEndTime: deliveryEndTime || '14:00',
            closedByCutoff: false,
            maxCapacity,
            bookedPlates: 0,
            zoneCounters: {},
            autoResetDaily: Boolean(autoResetDaily),
            dailyCutoffTime: dailyCutoffTime || '11:30',
            lastAutoResetDate: autoResetDaily && parsedCutoff.getTime() > Date.now() ? todayDhaka : undefined,
          });
        }

        // Bidirectional slot-owned dish assignment: sync dish membership atomically
        if (Array.isArray(payload.dishIds)) {
          const selectedDishSet = new Set(payload.dishIds.map((d: unknown) => String(d)));
          for (const dish of store.menuItems) {
            const hasSlot = dish.slotIds.includes(savedSlotId);
            const shouldHave = selectedDishSet.has(dish.id);
            if (shouldHave && !hasSlot) {
              dish.slotIds = [...dish.slotIds, savedSlotId];
            } else if (!shouldHave && hasSlot) {
              dish.slotIds = dish.slotIds.filter((sid) => sid !== savedSlotId);
            }
          }
        }

        const assignedDishCount = store.menuItems.filter((m) => m.slotIds.includes(savedSlotId)).length;
        pushAuditLog(store, {
          actorName: actor.name,
          actorRole: actor.role,
          action: 'UPSERT_SLOT',
          targetType: 'slot',
          targetId: savedSlotId,
          details: `Saved slot "${title}" (${status}, cutoff ${cutoffIso}, max ${maxCapacity} boxes, ${assignedDishCount} dishes).`,
        });
        await persistStore('slot_updated');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store) });
      }

      case 'upsert_zone': {
        if (!isOwnerOrManager) {
          return NextResponse.json({ error: 'Only Owner or Manager can edit delivery zones.' }, { status: 403 });
        }
        const code = String(payload.code || '').trim().toUpperCase().slice(0, 4);
        const name = String(payload.name || '').trim().slice(0, 80);
        if (!code || !name) {
          return NextResponse.json({ error: 'Zone code and name are required.' }, { status: 400 });
        }
        const idx = payload.id
          ? store.zones.findIndex((z) => z.id === String(payload.id))
          : store.zones.findIndex((z) => z.code === code);
        const deliveryFee = Math.max(0, parseBanglaInt(payload.deliveryFee, 20));
        const freeDeliveryMinBoxes = Math.max(0, parseBanglaInt(payload.freeDeliveryMinBoxes, 3));

        if (idx >= 0) {
          const z = store.zones[idx];
          z.code = code;
          z.name = name;
          z.nameBn = String(payload.nameBn || z.nameBn).trim().slice(0, 80);
          z.deliveryFee = deliveryFee;
          z.freeDeliveryMinBoxes = freeDeliveryMinBoxes;
          z.active = payload.active !== false;
        } else {
          store.zones.push({
            id: `zone-${code.toLowerCase()}-${crypto.randomBytes(2).toString('hex')}`,
            code,
            name,
            nameBn: String(payload.nameBn || name).trim().slice(0, 80),
            deliveryFee,
            freeDeliveryMinBoxes,
            active: payload.active !== false,
            sampleLat: store.brand.baseLat,
            sampleLng: store.brand.baseLng,
          });
        }
        pushAuditLog(store, {
          actorName: actor.name,
          actorRole: actor.role,
          action: 'UPSERT_ZONE',
          targetType: 'slot',
          targetId: code,
          details: `Saved delivery zone ${code} (${name}) — Fee ৳${deliveryFee}, free on ${freeDeliveryMinBoxes}+ boxes.`,
        });
        await persistStore('zone_updated');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store) });
      }

      case 'toggle_pack_item': {
        const orderId = String(payload.orderId || '');
        const order = store.orders.find((o) => o.id === orderId);
        if (!order) {
          return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
        }
        const current = new Set<number>(
          Array.isArray(order.packedItemIndices) ? order.packedItemIndices : []
        );
        if (payload.checkAll === true) {
          order.items.forEach((_, idx) => current.add(idx));
        } else if (payload.checkAll === false) {
          current.clear();
        } else {
          const itemIndex = Number(payload.itemIndex);
          if (!Number.isInteger(itemIndex) || itemIndex < 0 || itemIndex >= order.items.length) {
            return NextResponse.json({ error: 'Invalid item index.' }, { status: 400 });
          }
          if (typeof payload.checked === 'boolean') {
            if (payload.checked) current.add(itemIndex);
            else current.delete(itemIndex);
          } else {
            if (current.has(itemIndex)) current.delete(itemIndex);
            else current.add(itemIndex);
          }
        }
        order.packedItemIndices = Array.from(current).sort((a, b) => a - b);
        await persistStore('order_pack_tick');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store), order });
      }

      case 'update_order': {
        const orderId = String(payload.orderId || '');
        const order = store.orders.find((o) => o.id === orderId);
        if (!order) {
          return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
        }

        const nowIso = new Date().toISOString();
        const prevStatus = order.orderStatus;

        if (payload.paymentStatus && VALID_PAYMENT_STATUSES.includes(payload.paymentStatus)) {
          if (!isOwnerOrManager) {
            return NextResponse.json({ error: 'Only Owner or Manager can verify payments.' }, { status: 403 });
          }
          const nextPayStatus: PaymentStatus = payload.paymentStatus;
          order.paymentStatus = nextPayStatus;
          if (nextPayStatus === 'flagged_fake') {
            order.codDue = order.totalAmount;
            if (order.refundStatus === 'refund_due') {
              order.refundStatus = 'none';
            }
          } else if (nextPayStatus === 'verified' || nextPayStatus === 'pending_verify') {
            order.codDue = Math.max(0, order.totalAmount - order.advancePaid);
          } else if (nextPayStatus === 'cod_only') {
            order.codDue = order.totalAmount;
          }
        }

        if (payload.orderStatus && VALID_ORDER_STATUSES.includes(payload.orderStatus)) {
          const nextStatus: OrderStatus = payload.orderStatus;
          // Kitchen staff can only move orders to packed
          if (actor.role === 'kitchen_staff' && nextStatus !== 'packed') {
            return NextResponse.json(
              { error: 'Kitchen staff can only mark approved orders as packed.' },
              { status: 403 }
            );
          }

          // Enforce per-item packing verification before marking packed
          if (nextStatus === 'packed' && order.items.length > 0) {
            const packedSet = new Set(
              Array.isArray(order.packedItemIndices) ? order.packedItemIndices : []
            );
            const allChecked = order.items.every((_, idx) => packedSet.has(idx));
            if (!allChecked) {
              return NextResponse.json(
                {
                  error:
                    'Tick off every item in this order to verify packing before marking it Packed.',
                },
                { status: 400 }
              );
            }
          }

          const wasInactive = prevStatus === 'cancelled' || prevStatus === 'rejected';
          const isNowInactive = nextStatus === 'cancelled' || nextStatus === 'rejected';

          // Decrement CRM stats if rolling back a previously delivered order
          if (prevStatus === 'delivered' && nextStatus !== 'delivered') {
            const cust = store.customers[order.customerPhone];
            if (cust) {
              cust.deliveredCount = Math.max(0, cust.deliveredCount - 1);
              cust.totalSpent = Math.max(0, cust.totalSpent - order.totalAmount);
              cust.updatedAt = nowIso;
            }
          }

          // Re-reserve slot capacity and promo usage if restoring a cancelled/rejected order to active
          if (wasInactive && !isNowInactive) {
            const slot = store.slots.find((s) => s.id === order.slotId);
            if (slot) {
              slot.bookedPlates += order.totalBoxes;
              if (slot.bookedPlates >= slot.maxCapacity && slot.status === 'open') {
                slot.status = 'closed';
              }
            }
            if (order.promoCode && Array.isArray(store.promoCodes)) {
              const promoRef = store.promoCodes.find(
                (p) => p.code.toUpperCase() === order.promoCode!.toUpperCase()
              );
              if (promoRef) promoRef.usedCount = (promoRef.usedCount || 0) + 1;
            }
          }

          order.orderStatus = nextStatus;
          if (nextStatus === 'approved' && !order.approvedAt) order.approvedAt = nowIso;
          if (nextStatus === 'packed' && !order.packedAt) order.packedAt = nowIso;
          if (nextStatus === 'delivered') {
            order.deliveredAt = nowIso;
            order.cashCollectedByRider =
              payload.cashCollected !== undefined
                ? Math.max(0, parseBanglaInt(payload.cashCollected, order.codDue))
                : order.codDue;
            const cust = store.customers[order.customerPhone];
            if (cust && prevStatus !== 'delivered') {
              cust.deliveredCount += 1;
              cust.totalSpent += order.totalAmount;
              if (cust.deliveredCount >= 3 && cust.riskLevel === 'new') {
                cust.riskLevel = 'trusted';
              }
              cust.updatedAt = nowIso;
            }
            if (order.assignedRiderId && order.assignedRiderName && prevStatus !== 'delivered') {
              const r = store.riders.find((x) => x.id === order.assignedRiderId);
              pushRiderActivity(store, {
                riderId: order.assignedRiderId,
                riderName: order.assignedRiderName,
                action: 'delivered',
                orderId: order.id,
                boxToken: order.boxToken,
                customerName: order.customerName,
                customerPhone: order.customerPhone,
                zoneName: order.zoneName,
                messAddress: order.messAddress,
                codCollected: order.cashCollectedByRider,
                earningsImpact: r?.commissionPerDelivery ?? 20,
                note: `Marked delivered by ${actor.name}`,
              });
            }
          }
          if (nextStatus === 'returned' && prevStatus !== 'returned') {
            const reason = String(payload.returnReason || 'Delivery failed / returned').trim().slice(0, 100);
            const note = String(payload.returnNote || '').trim().slice(0, 220);
            order.returnReason = reason;
            order.returnNote = note || undefined;
            order.returnedAt = nowIso;
            order.returnedByRiderId = order.assignedRiderId;
            if (order.assignedRiderId && order.assignedRiderName) {
              pushRiderActivity(store, {
                riderId: order.assignedRiderId,
                riderName: order.assignedRiderName,
                action: 'returned',
                orderId: order.id,
                boxToken: order.boxToken,
                customerName: order.customerName,
                customerPhone: order.customerPhone,
                zoneName: order.zoneName,
                messAddress: order.messAddress,
                reason,
                note: note || undefined,
              });
            }
          }
          if ((nextStatus === 'cancelled' || nextStatus === 'rejected') && prevStatus !== 'cancelled' && prevStatus !== 'rejected') {
            order.cancelledAt = nowIso;
            const slot = store.slots.find((s) => s.id === order.slotId);
            if (slot) {
              slot.bookedPlates = Math.max(0, slot.bookedPlates - order.totalBoxes);
              // Only auto-reopen capacity-closed slots if cutoff has NOT expired and was NOT cutoff-locked
              if (
                slot.status === 'closed' &&
                !slot.closedByCutoff &&
                new Date(slot.cutoffIso).getTime() > Date.now() &&
                slot.bookedPlates < slot.maxCapacity
              ) {
                slot.status = 'open';
              }
            }
            if (
              order.advancePaid > 0 &&
              order.paymentStatus !== 'flagged_fake' &&
              order.refundStatus === 'none'
            ) {
              order.refundStatus = 'refund_due';
            }
            if (order.promoCode && Array.isArray(store.promoCodes)) {
              const promoRef = store.promoCodes.find(
                (p) => p.code.toUpperCase() === order.promoCode!.toUpperCase()
              );
              if (promoRef) promoRef.usedCount = Math.max(0, (promoRef.usedCount || 0) - 1);
            }
            if (order.assignedRiderId && order.assignedRiderName) {
              pushRiderActivity(store, {
                riderId: order.assignedRiderId,
                riderName: order.assignedRiderName,
                action: 'cancelled',
                orderId: order.id,
                boxToken: order.boxToken,
                customerName: order.customerName,
                customerPhone: order.customerPhone,
                zoneName: order.zoneName,
                messAddress: order.messAddress,
                note: `Order ${nextStatus} by ${actor.name}`,
              });
            }
          }
          if (nextStatus === 'unreachable' && prevStatus !== 'unreachable') {
            const cust = store.customers[order.customerPhone];
            if (cust) {
              cust.ghostedCount += 1;
              if (cust.ghostedCount >= 2) {
                cust.riskLevel = 'high';
                cust.forceAdvance = true;
              }
              cust.updatedAt = nowIso;
            }
            if (order.assignedRiderId && order.assignedRiderName) {
              pushRiderActivity(store, {
                riderId: order.assignedRiderId,
                riderName: order.assignedRiderName,
                action: 'unreachable',
                orderId: order.id,
                boxToken: order.boxToken,
                customerName: order.customerName,
                customerPhone: order.customerPhone,
                zoneName: order.zoneName,
                messAddress: order.messAddress,
                reason: order.returnReason || 'Customer unreachable',
                note: order.returnNote,
              });
            }
          }
        }

        if (payload.assignedRiderId !== undefined) {
          if (!isOwnerOrManager) {
            return NextResponse.json({ error: 'Only Owner or Manager can assign riders.' }, { status: 403 });
          }
          const rid = String(payload.assignedRiderId || '');
          if (!rid) {
            order.assignedRiderId = undefined;
            order.assignedRiderName = undefined;
            order.assignedRiderPhone = undefined;
          } else {
            const rider = store.riders.find((r) => r.id === rid && r.active);
            if (!rider) {
              return NextResponse.json({ error: 'Selected rider is not active.' }, { status: 400 });
            }
            const changedRider = order.assignedRiderId !== rider.id;
            order.assignedRiderId = rider.id;
            order.assignedRiderName = rider.name;
            order.assignedRiderPhone = rider.phone;
            if (order.orderStatus === 'packed' || order.orderStatus === 'approved') {
              order.orderStatus = 'out_for_delivery';
              if (order.items.length > 0 && (!order.packedItemIndices || order.packedItemIndices.length < order.items.length)) {
                order.packedItemIndices = order.items.map((_, idx) => idx);
              }
              if (!order.packedAt) order.packedAt = nowIso;
            }
            if (changedRider) {
              pushRiderActivity(store, {
                riderId: rider.id,
                riderName: rider.name,
                action: order.orderStatus === 'out_for_delivery' ? 'out_for_delivery' : 'assigned',
                orderId: order.id,
                boxToken: order.boxToken,
                customerName: order.customerName,
                customerPhone: order.customerPhone,
                zoneName: order.zoneName,
                messAddress: order.messAddress,
                note: `Assigned by ${actor.name}`,
              });
            }
          }
        }

        if (payload.refundStatus === 'refunded') {
          if (!isOwnerOrManager) {
            return NextResponse.json({ error: 'Only Owner or Manager can mark refunds.' }, { status: 403 });
          }
          if (order.advancePaid <= 0 || order.paymentStatus === 'flagged_fake') {
            return NextResponse.json(
              { error: 'Cannot mark refund on an order with no valid advance payment.' },
              { status: 400 }
            );
          }
          order.refundStatus = 'refunded';
          order.refundTrxId = String(payload.refundTrxId || 'MANUAL-REFUND').trim().toUpperCase().slice(0, 40);
          order.refundedAt = nowIso;
        }

        pushAuditLog(store, {
          actorName: actor.name,
          actorRole: actor.role,
          action: 'UPDATE_ORDER',
          targetType: 'order',
          targetId: order.boxToken,
          details: `Order ${order.boxToken}: status=${order.orderStatus}, payment=${order.paymentStatus}${
            order.assignedRiderName ? `, rider=${order.assignedRiderName}` : ''
          }.`,
        });
        await persistStore('order_updated');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store), order });
      }

      case 'bulk_assign_zone_rider': {
        if (!isOwnerOrManager) {
          return NextResponse.json(
            { error: 'Only Owner or Manager can bulk assign riders.' },
            { status: 403 }
          );
        }
        const zoneCode = String(payload.zoneCode || '').trim().toUpperCase();
        const riderId = String(payload.riderId || '').trim();
        const orderIdsFilter = Array.isArray(payload.orderIds)
          ? new Set(payload.orderIds.map((x: unknown) => String(x)))
          : null;

        if (!zoneCode || !riderId) {
          return NextResponse.json(
            { error: 'Delivery zone and rider are required.' },
            { status: 400 }
          );
        }
        const rider = store.riders.find((r) => r.id === riderId && r.active);
        if (!rider) {
          return NextResponse.json({ error: 'Selected rider is not active.' }, { status: 400 });
        }

        const targets = store.orders.filter((o) => {
          if (o.zoneCode.toUpperCase() !== zoneCode) return false;
          if (o.orderStatus !== 'packed') return false;
          if (orderIdsFilter && !orderIdsFilter.has(o.id)) return false;
          return true;
        });

        if (targets.length === 0) {
          return NextResponse.json(
            { error: `No packed orders waiting in Zone ${zoneCode}.` },
            { status: 400 }
          );
        }

        const nowIso = new Date().toISOString();
        const tokens: string[] = [];
        for (const order of targets) {
          order.assignedRiderId = rider.id;
          order.assignedRiderName = rider.name;
          order.assignedRiderPhone = rider.phone;
          order.orderStatus = 'out_for_delivery';
          if (
            order.items.length > 0 &&
            (!order.packedItemIndices || order.packedItemIndices.length < order.items.length)
          ) {
            order.packedItemIndices = order.items.map((_, idx) => idx);
          }
          if (!order.packedAt) order.packedAt = nowIso;
          tokens.push(order.boxToken);

          pushRiderActivity(store, {
            riderId: rider.id,
            riderName: rider.name,
            action: 'out_for_delivery',
            orderId: order.id,
            boxToken: order.boxToken,
            customerName: order.customerName,
            customerPhone: order.customerPhone,
            zoneName: order.zoneName,
            messAddress: order.messAddress,
            note: `Bulk zone dispatch (${zoneCode}) by ${actor.name}`,
          });
        }

        pushAuditLog(store, {
          actorName: actor.name,
          actorRole: actor.role,
          action: 'BULK_ASSIGN_ZONE_RIDER',
          targetType: 'rider',
          targetId: rider.id,
          details: `Dispatched ${targets.length} packed Zone ${zoneCode} order(s) (${tokens.join(', ')}) to ${rider.name}.`,
        });
        await persistStore('order_updated');
        return NextResponse.json({
          state: sanitizeStoreForAdmin(store),
          assignedCount: targets.length,
          tokens,
        });
      }

      case 'update_customer': {
        if (!isOwnerOrManager) {
          return NextResponse.json({ error: 'Only Owner or Manager can edit customer profiles.' }, { status: 403 });
        }
        const phone = normalizeBdPhone(String(payload.phone || ''));
        const cust = store.customers[phone];
        if (!cust) {
          return NextResponse.json({ error: 'Customer profile not found.' }, { status: 404 });
        }
        if (typeof payload.name === 'string' && payload.name.trim()) {
          cust.name = payload.name.trim().slice(0, 80);
        }
        if (typeof payload.zoneCode === 'string' && payload.zoneCode.trim()) {
          const zCode = payload.zoneCode.trim().toUpperCase().slice(0, 4);
          if (store.zones.some((z) => z.code === zCode)) {
            cust.zoneCode = zCode;
          }
        }
        if (typeof payload.messAddress === 'string') {
          cust.messAddress = payload.messAddress.trim().slice(0, 160);
        }
        if (typeof payload.floorRoom === 'string') {
          cust.floorRoom = payload.floorRoom.trim().slice(0, 60);
        }
        if (typeof payload.savedDeliveryNote === 'string') {
          cust.savedDeliveryNote = payload.savedDeliveryNote.trim().slice(0, 180) || undefined;
        }
        if (payload.riskLevel && VALID_RISK_LEVELS.includes(payload.riskLevel)) {
          cust.riskLevel = payload.riskLevel;
        }
        if (typeof payload.forceAdvance === 'boolean') {
          cust.forceAdvance = payload.forceAdvance;
        }
        if (typeof payload.adminNotes === 'string') {
          cust.adminNotes = payload.adminNotes.trim().slice(0, 240);
        }
        cust.updatedAt = new Date().toISOString();

        pushAuditLog(store, {
          actorName: actor.name,
          actorRole: actor.role,
          action: 'UPDATE_CUSTOMER',
          targetType: 'customer',
          targetId: phone,
          details: `Updated profile/risk for ${cust.name} (${phone}): risk=${cust.riskLevel}, forceAdvance=${cust.forceAdvance}.`,
        });
        await persistStore('customer_updated');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store) });
      }

      case 'upsert_rider': {
        if (!isOwnerOrManager) {
          return NextResponse.json({ error: 'Only Owner or Manager can manage riders.' }, { status: 403 });
        }
        const name = String(payload.name || '').trim().slice(0, 60);
        const phone = normalizeBdPhone(String(payload.phone || ''));
        const username = String(payload.username || '').trim().toLowerCase().slice(0, 30);
        if (!name || !username) {
          return NextResponse.json({ error: 'Rider name and username are required.' }, { status: 400 });
        }
        const idx = payload.id
          ? store.riders.findIndex((r) => r.id === String(payload.id))
          : -1;
        const commission = Math.max(0, parseBanglaInt(payload.commissionPerDelivery, 20));
        const shiftBonus = Math.max(0, parseBanglaInt(payload.shiftBonus, 80));
        const zones: string[] = Array.isArray(payload.assignedZoneCodes)
          ? payload.assignedZoneCodes.map((z: unknown) => String(z).toUpperCase())
          : ['H', 'I'];

        if (idx >= 0) {
          const r = store.riders[idx];
          if (
            r.username.toLowerCase() !== username &&
            store.riders.some((other) => other.id !== r.id && other.username.toLowerCase() === username)
          ) {
            return NextResponse.json({ error: 'Rider username already exists.' }, { status: 409 });
          }
          r.name = name;
          r.phone = phone || r.phone;
          r.username = username;
          r.commissionPerDelivery = commission;
          r.shiftBonus = shiftBonus;
          r.assignedZoneCodes = zones;
          r.active = payload.active !== false;
          if (typeof payload.password === 'string' && payload.password.trim().length >= 4) {
            r.passwordHash = hashPassword(payload.password.trim());
          }
          // Keep rider name & phone synced on assigned orders
          for (const ord of store.orders) {
            if (ord.assignedRiderId === r.id) {
              ord.assignedRiderName = r.name;
              ord.assignedRiderPhone = r.phone;
            }
          }
        } else {
          if (store.riders.some((r) => r.username.toLowerCase() === username)) {
            return NextResponse.json({ error: 'Rider username already exists.' }, { status: 409 });
          }
          const rawPass =
            typeof payload.password === 'string' && payload.password.trim().length >= 4
              ? payload.password.trim()
              : '1234';
          store.riders.push({
            id: `rider-${crypto.randomBytes(3).toString('hex')}`,
            name,
            phone: phone || '01700000000',
            username,
            passwordHash: hashPassword(rawPass),
            active: true,
            commissionPerDelivery: commission,
            shiftBonus,
            assignedZoneCodes: zones,
            createdAt: new Date().toISOString(),
          });
        }

        pushAuditLog(store, {
          actorName: actor.name,
          actorRole: actor.role,
          action: 'UPSERT_RIDER',
          targetType: 'rider',
          targetId: username,
          details: `Saved rider "${name}" (৳${commission}/delivery, bonus ৳${shiftBonus}, zones ${zones.join(', ')}).`,
        });
        await persistStore('rider_updated');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store) });
      }

      case 'settle_rider_shift': {
        if (!isOwnerOrManager) {
          return NextResponse.json({ error: 'Only Owner or Manager can settle rider shifts.' }, { status: 403 });
        }
        const riderId = String(payload.riderId || '');
        const targetDate =
          typeof payload.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.date)
            ? payload.date
            : toDhakaDateStr(new Date());
        const paymentMethod: SettlementPaymentMethod = VALID_PAYMENT_METHODS.includes(
          payload.paymentMethod
        )
          ? payload.paymentMethod
          : 'cash';
        const paymentTrxId = String(payload.paymentTrxId || '').trim().toUpperCase().slice(0, 50);
        const paymentNote = String(payload.paymentNote || '').trim().slice(0, 220);

        const rider = store.riders.find((r) => r.id === riderId);
        if (!rider) {
          return NextResponse.json({ error: 'Rider not found.' }, { status: 404 });
        }
        const delivered = store.orders.filter(
          (o) =>
            o.assignedRiderId === rider.id &&
            o.orderStatus === 'delivered' &&
            (payload.date ? toDhakaDateStr(o.placedAt) === targetDate : true)
        );
        const grossCash = delivered.reduce(
          (sum, o) => sum + (o.cashCollectedByRider ?? o.codDue),
          0
        );
        const riderEarnings =
          delivered.length * rider.commissionPerDelivery +
          (delivered.length > 0 ? rider.shiftBonus : 0);
        const netHandover = Math.max(0, grossCash - riderEarnings);
        const netPayableToRider = Math.max(0, riderEarnings - grossCash);

        const priorSettlements = store.riderSettlements.filter(
          (s) => s.riderId === rider.id && s.date === targetDate
        );
        const alreadySettledCount = priorSettlements.reduce((s, r) => s + r.deliveredCount, 0);
        const alreadySettledCod = priorSettlements.reduce((s, r) => s + r.codCollected, 0);
        const alreadySettledEarnings = priorSettlements.reduce((s, r) => s + r.riderEarnings, 0);
        const alreadySettledHandover = priorSettlements.reduce((s, r) => s + r.netCashHandedOver, 0);
        const alreadySettledPayable = priorSettlements.reduce(
          (s, r) => s + (r.netPayableToRider ?? 0),
          0
        );

        const remainingCount = Math.max(0, delivered.length - alreadySettledCount);
        const remainingCod = Math.max(0, grossCash - alreadySettledCod);
        const remainingEarnings = Math.max(0, riderEarnings - alreadySettledEarnings);
        const remainingHandover = Math.max(0, netHandover - alreadySettledHandover);
        const remainingPayableToRider = Math.max(0, netPayableToRider - alreadySettledPayable);

        if (
          delivered.length === 0 ||
          (remainingHandover === 0 && remainingPayableToRider === 0 && remainingCount === 0)
        ) {
          return NextResponse.json(
            { error: `${rider.name} is already fully settled for ${targetDate}.` },
            { status: 400 }
          );
        }

        const settledAt = new Date().toISOString();

        rider.shiftSettledAt = settledAt;
        rider.lastSettledNetCash =
          remainingHandover > 0 ? remainingHandover : remainingPayableToRider;

        store.riderSettlements.unshift({
          id: `settle-${crypto.randomBytes(4).toString('hex')}`,
          riderId: rider.id,
          riderName: rider.name,
          date: targetDate,
          deliveredCount: remainingCount,
          codCollected: remainingCod,
          riderEarnings: remainingEarnings,
          netCashHandedOver: remainingHandover,
          netPayableToRider: remainingPayableToRider,
          paymentMethod,
          paymentTrxId: paymentTrxId || undefined,
          paymentNote: paymentNote || undefined,
          settledBy: actor.name,
          settledAt,
        });

        pushRiderActivity(store, {
          riderId: rider.id,
          riderName: rider.name,
          action: 'settled',
          codCollected: remainingCod,
          earningsImpact: remainingEarnings,
          paymentMethod,
          paymentTrxId: paymentTrxId || undefined,
          note:
            paymentNote ||
            `Settled ${remainingCount} deliveries (${targetDate}) · ${
              remainingPayableToRider > 0
                ? `Paid rider ৳${remainingPayableToRider}`
                : `Net handover ৳${remainingHandover}`
            } by ${actor.name}`,
        });

        pushNotification(store, {
          type: 'zone_completed',
          title: `Rider Shift Settled — ${rider.name}`,
          message: `Settled ${remainingCount} deliveries · Gross COD ৳${remainingCod} · Earnings ৳${remainingEarnings} · ${
            remainingPayableToRider > 0
              ? `Pay rider ৳${remainingPayableToRider}`
              : `Net ৳${remainingHandover}`
          } (${paymentMethod.toUpperCase()}${paymentTrxId ? ` · ${paymentTrxId}` : ''}).`,
          priority: 'normal',
          targetTab: 'riders',
          targetId: rider.id,
        });
        pushAuditLog(store, {
          actorName: actor.name,
          actorRole: actor.role,
          action: 'SETTLE_RIDER_SHIFT',
          targetType: 'rider',
          targetId: rider.id,
          details: `Settled ${rider.name} (${targetDate}): ${
            remainingPayableToRider > 0
              ? `Pay rider ৳${remainingPayableToRider}`
              : `Net ৳${remainingHandover}`
          } via ${paymentMethod}${paymentTrxId ? ` (${paymentTrxId})` : ''}.`,
        });
        await persistStore('rider_settled');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store) });
      }

      case 'add_expense': {
        if (!isOwnerOrManager) {
          return NextResponse.json({ error: 'Only Owner or Manager can log expenses.' }, { status: 403 });
        }
        const title = String(payload.title || '').trim().slice(0, 140);
        const amount = Math.max(1, parseBanglaInt(payload.amount, 0));
        if (!title || amount <= 0) {
          return NextResponse.json({ error: 'Expense title and valid amount are required.' }, { status: 400 });
        }
        const category: ExpenseCategory = VALID_EXPENSE_CATS.includes(payload.category)
          ? payload.category
          : 'bazaar';
        const today = toDhakaDateStr(new Date());
        store.expenses.unshift({
          id: `exp-${crypto.randomBytes(4).toString('hex')}`,
          date: typeof payload.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.date) ? payload.date : today,
          category,
          title,
          amount,
          notes: String(payload.notes || '').trim().slice(0, 160) || undefined,
          createdBy: actor.name,
          createdAt: new Date().toISOString(),
        });
        pushAuditLog(store, {
          actorName: actor.name,
          actorRole: actor.role,
          action: 'ADD_EXPENSE',
          targetType: 'expense',
          targetId: category,
          details: `Logged ৳${amount} (${category}): ${title}`,
        });
        await persistStore('expense_updated');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store) });
      }

      case 'delete_expense': {
        if (!isOwnerOrManager) {
          return NextResponse.json({ error: 'Only Owner or Manager can remove expenses.' }, { status: 403 });
        }
        const id = String(payload.id || '');
        store.expenses = store.expenses.filter((e) => e.id !== id);
        await persistStore('expense_updated');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store) });
      }

      case 'upsert_promo': {
        if (!isOwnerOrManager) {
          return NextResponse.json({ error: 'Only Owner or Manager can manage promo codes.' }, { status: 403 });
        }
        if (!Array.isArray(store.promoCodes)) store.promoCodes = [];
        const id = String(payload.id || '').trim();
        const code = String(payload.code || '')
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_-]/g, '')
          .slice(0, 24);
        if (!code || code.length < 3) {
          return NextResponse.json(
            { error: 'Promo code must be at least 3 letters/numbers.' },
            { status: 400 }
          );
        }
        const duplicate = store.promoCodes.find(
          (p) => p.code.toUpperCase() === code && p.id !== id
        );
        if (duplicate) {
          return NextResponse.json(
            { error: `Promo code "${code}" already exists.` },
            { status: 409 }
          );
        }
        const discountType: PromoDiscountType =
          payload.discountType === 'percent' ? 'percent' : 'fixed';
        const rawVal = Math.max(1, parseBanglaInt(payload.discountValue, 20));
        const discountValue = discountType === 'percent' ? Math.min(90, rawVal) : rawVal;
        const minOrderAmount = Math.max(0, parseBanglaInt(payload.minOrderAmount, 0));
        const maxDiscount =
          payload.maxDiscount !== '' && payload.maxDiscount !== null && payload.maxDiscount !== undefined
            ? Math.max(1, parseBanglaInt(payload.maxDiscount, 0))
            : undefined;
        const usageLimit =
          payload.usageLimit !== '' && payload.usageLimit !== null && payload.usageLimit !== undefined
            ? Math.max(1, parseBanglaInt(payload.usageLimit, 0))
            : undefined;
        const expiresAt =
          typeof payload.expiresAt === 'string' && payload.expiresAt.trim()
            ? new Date(
                payload.expiresAt.length === 10
                  ? `${payload.expiresAt}T23:59:59+06:00`
                  : payload.expiresAt
              ).toISOString()
            : undefined;
        const existingIdx = id ? store.promoCodes.findIndex((p) => p.id === id) : -1;
        const existing = existingIdx >= 0 ? store.promoCodes[existingIdx] : null;
        const promo: PromoCode = {
          id: existing ? existing.id : `promo-${crypto.randomBytes(3).toString('hex')}`,
          code,
          descriptionEn: String(payload.descriptionEn || '').trim().slice(0, 120) || (discountType === 'percent' ? `${discountValue}% off orders` : `৳${discountValue} off orders`),
          descriptionBn: String(payload.descriptionBn || '').trim().slice(0, 120) || (discountType === 'percent' ? `${discountValue}% ছাড়` : `৳${discountValue} ছাড়`),
          discountType,
          discountValue,
          minOrderAmount,
          maxDiscount: discountType === 'percent' ? maxDiscount : undefined,
          usageLimit,
          usedCount: existing?.usedCount || 0,
          firstOrderOnly: Boolean(payload.firstOrderOnly),
          expiresAt: expiresAt && !Number.isNaN(new Date(expiresAt).getTime()) ? expiresAt : undefined,
          active: payload.active !== false,
          createdAt: existing?.createdAt || new Date().toISOString(),
        };
        if (existingIdx >= 0) {
          store.promoCodes[existingIdx] = promo;
        } else {
          store.promoCodes.unshift(promo);
        }
        pushAuditLog(store, {
          actorName: actor.name,
          actorRole: actor.role,
          action: existing ? 'UPDATE_PROMO' : 'CREATE_PROMO',
          targetType: 'promo',
          targetId: promo.code,
          details: `${existing ? 'Updated' : 'Created'} promo ${promo.code} (${promo.discountType === 'percent' ? `${promo.discountValue}%` : `৳${promo.discountValue}`}, min ৳${promo.minOrderAmount}).`,
        });
        await persistStore('promo_updated');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store), promo });
      }

      case 'delete_promo': {
        if (!isOwnerOrManager) {
          return NextResponse.json({ error: 'Only Owner or Manager can delete promo codes.' }, { status: 403 });
        }
        const id = String(payload.id || '');
        const existing = (store.promoCodes || []).find((p) => p.id === id);
        store.promoCodes = (store.promoCodes || []).filter((p) => p.id !== id);
        if (existing) {
          pushAuditLog(store, {
            actorName: actor.name,
            actorRole: actor.role,
            action: 'DELETE_PROMO',
            targetType: 'promo',
            targetId: existing.code,
            details: `Deleted promo code ${existing.code}.`,
          });
        }
        await persistStore('promo_updated');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store) });
      }

      case 'mark_notifications_read': {
        const id = payload.id ? String(payload.id) : null;
        for (const n of store.notifications) {
          if (!id || n.id === id) n.read = true;
        }
        await persistStore('notifications_read');
        return NextResponse.json({ state: sanitizeStoreForAdmin(store) });
      }

      default:
        return NextResponse.json({ error: `Unsupported action "${action}".` }, { status: 400 });
    }
  } catch (error) {
    console.error('Admin action failed:', error);
    return NextResponse.json({ error: 'Failed to apply admin change.' }, { status: 500 });
  }
}
