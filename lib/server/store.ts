import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  type AdminNotification,
  type AuditLogEntry,
  type BrandConfig,
  type CustomerProfile,
  type DailyExpense,
  type DeliveryZone,
  type HeroConfig,
  type HistoricalDayMetric,
  type KitchenFormulaConfig,
  type MealSlot,
  type MenuCategory,
  type MenuCategoryConfig,
  type MenuItem,
  type MenuUnitType,
  type OrderLineItem,
  type OrderRecord,
  type PieceVariant,
  type PromoCode,
  type RiderAccount,
  type RiderActivityLog,
  type RiderSettlementRecord,
  type StaffRole,
  type StaffUser,
  type StoreState,
  type StoryConfig,
} from '@/lib/types';
import {
  calculateLinearUnitPrice,
  formatUnitLabel,
  normalizeStepQuantity,
  parseHalfStepQuantity,
  parseQuantityForStep,
} from '@/lib/numerals';
import { hashPassword } from './auth';
import { broadcastRealtime } from './realtime';
import {
  fetchStoreFromSupabase,
  getSupabaseAdmin,
  isSupabaseConfigured,
  STORE_ROW_ID,
  STORE_TABLE,
  upsertStoreToSupabase,
} from './supabase';

const DATA_DIR = path.join(process.cwd(), '.ghoroa-data');
const DATA_FILE = path.join(DATA_DIR, 'store.json');
const CURRENT_SCHEMA_VERSION = 5;

declare global {
  var _ghoroaStore: StoreState | undefined;
  var _ghoroaStoreReady: boolean | undefined;
  var _ghoroaRemoteVerified: boolean | undefined;
  var _ghoroaStoreInitPromise: Promise<void> | undefined;
  var _ghoroaPersistPromise: Promise<void> | undefined;
}

function makeIsoOffset(minutesFromNow: number): string {
  return new Date(Date.now() + minutesFromNow * 60_000).toISOString();
}

function getTodayDateStr(daysAgo = 0): string {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function getShortDayLabel(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function buildVariantsFromBase(
  baseUnitPrice: number,
  unitType: MenuUnitType,
  recommendedAmounts: number[],
  allowHalfStep = true,
  popularAmount?: number
): PieceVariant[] {
  const minVal = allowHalfStep ? 0.5 : 1;
  const unique = Array.from(
    new Set(
      recommendedAmounts
        .map((n) => normalizeStepQuantity(Number(n) || 1, allowHalfStep, minVal, 20))
        .filter((n) => Number.isFinite(n) && n >= minVal)
    )
  ).sort((a, b) => a - b);

  const fallback = allowHalfStep ? [0.5, 1, 1.5, 2] : [1, 2, 3];
  const list = unique.length > 0 ? unique : fallback;
  const targetPopular = popularAmount ?? (list.includes(1) ? 1 : list[0]);

  return list.map((pieces) => {
    const labels = formatUnitLabel(pieces, unitType);
    return {
      pieces,
      labelEn: labels.en,
      labelBn: labels.bn,
      price: calculateLinearUnitPrice(baseUnitPrice, pieces),
      popular: pieces === targetPopular,
      enabled: true,
    };
  });
}

export function createDefaultHero(): HeroConfig {
  return {
    eyebrow: 'Khulna University Homemade Kitchen',
    eyebrowBn: 'খুলনা বিশ্ববিদ্যালয় হোমমেড কিচেন',
    headline: 'Fresh home-cooked meals, served warm to your door',
    headlineBn: 'খাঁটি ঘরোয়া রান্না — প্রতিদিন তাজা ও উষ্ণ পরিবেশন',
    subheadline:
      'Cooked fresh every morning near KU Main Gate with clean spices and zero shortcuts. Pick your rice, curry, dal, and bhorta separately in the exact portion you want.',
    subheadlineBn:
      'খুলনা বিশ্ববিদ্যালয় মেইন গেটের কাছে প্রতিদিন সকালে তাজা বাজার ও ঘরোয়া মসলায় রান্না করা হয়। ভাত, পোলাও, মাংস, মাছ, ডাল ও ভর্তা প্রতিটি পদ আলাদাভাবে নিজের পছন্দমতো পরিমাণে অর্ডার করুন।',
    ctaLabel: 'Explore Today’s Menu',
    ctaLabelBn: 'আজকের মেনু দেখুন',
    secondaryCtaLabel: '',
    imageUrl: '/images/hero_bangladeshi_feast.jpg',
    highlightNote: 'Free delivery on 3+ meal boxes · Cooked fresh in small daily batches',
    highlightNoteBn: '৩+ আইটেমে ফ্রি ডেলিভারি · গরম ফয়েল প্যাকে পরিবেশন',
  };
}

export function createDefaultStory(): StoryConfig {
  return {
    eyebrowEn: 'Our Kitchen Story',
    eyebrowBn: 'আমাদের গল্প',
    headlineEn: 'Born from a simple promise: honest home-cooked meals away from home',
    headlineBn: 'বাড়ির বাইরে থেকেও মায়ের হাতের খাঁটি ঘরোয়া স্বাদ — এটাই আমাদের শুরু',
    subtitleEn:
      'Started right beside Khulna University Main Gate so students and families never have to settle for oily hotel food or stale reheated curries.',
    subtitleBn:
      'খুলনা বিশ্ববিদ্যালয় মেইন গেটের পাশেই আমাদের ছোট্ট ঘরোয়া রান্নাঘরের যাত্রা — যাতে মেস, হল কিংবা বাসার সবাই প্রতিদিন কম তেলে তাজা ও স্বাস্থ্যসম্মত ঘরের খাবার খেতে পারে।',
    imageUrl: '/images/hero_bangladeshi_feast.jpg',
    paragraphsEn: [
      'Every morning at 6:00 AM, our kitchen team visits the local Khulna fresh bazaar to hand-pick river Rui, tender beef, Sonali chicken, crisp vegetables, and clean Miniket rice. Nothing is frozen overnight or reused from previous shifts.',
      'Unlike commercial restaurants that cook massive cauldrons with heavy oil and artificial color, Ghoroa cooks strictly in pre-ordered daily batches. Because we know exact portions ahead of cutoff time, every plate arrives steaming warm with zero food waste.',
      'Our 0.5-step portion ordering was designed specifically for students — whether you want half a plate of rice with two pieces of beef, or a light dal-bhorta dinner before exams, you pay fairly for the exact portion on your plate.',
    ],
    paragraphsBn: [
      'প্রতিদিন ভোর ৬টায় আমাদের কিচেন টিম খুলনার স্থানীয় কাঁচাবাজার থেকে তাজা নদীর রুই, মানসম্মত গরুর মাংস, সোনালি মুরগি, দেশি সবজি ও বাছাইকৃত মিনিকেট চাল সংগ্রহ করে। আগের বেলার কোনো বাসি খাবার বা ফ্রিজে রাখা তরকারি কখনো পরিবেশন করা হয় না।',
      'সাধারণ হোটেলের মতো অতিরিক্ত তেল, টেস্টিং সল্ট বা কৃত্রিম রঙ দিয়ে নয় — ঘরোয়া রান্না হয় একদম নির্দিষ্ট প্রি-অর্ডার ব্যাচে। অর্ডার কাট-অফের পর প্রতিটি পদ টাটকা রান্না হয়ে ফুড-গ্রেড ফয়েল প্যাকে গরম অবস্থায় পৌঁছে দেওয়া হয়।',
      'শিক্ষার্থীদের বাজেট ও ক্ষুধার কথা ভেবেই আমাদের ০.৫-স্টেপ অর্ডারিং ব্যবস্থা — কেউ আধা প্লেট ভাত আর ১.৫ পিস মাংস চাইলে, কিংবা পরীক্ষার রাতে হালকা ডাল-ভর্তা চাইলে, ঠিক যতটুকু খাবেন ঠিক ততটুকুরই ন্যায্য দাম দেবেন।',
    ],
    highlights: [
      {
        titleEn: 'Daily Fresh Bazaar',
        titleBn: 'প্রতিদিন সকালের তাজা বাজার',
        descriptionEn: 'Fresh fish, meat, and clean vegetables sourced each morning before cooking begins.',
        descriptionBn: 'রান্নার আগেই প্রতিদিন সকালে বাছাইকৃত তাজা মাছ, মাংস ও শাকসবজি সংগ্রহ করা হয়।',
      },
      {
        titleEn: 'Zero Tasting Salt & Light Oil',
        titleBn: 'কম তেল ও খাঁটি ঘরোয়া মসলা',
        descriptionEn: 'Hand-ground spices, measured soybean & mustard oil, safe for everyday student meals.',
        descriptionBn: 'কোনো টেস্টিং সল্ট বা কৃত্রিম রঙ ছাড়াই প্রতিদিনের খাওয়ার উপযোগী হালকা ও স্বাস্থ্যকর রান্না।',
      },
      {
        titleEn: 'Strict Batch Timing',
        titleBn: 'সময়মতো ব্যাচ ডেলিভারি',
        descriptionEn: 'Lunch and Dinner batches close on schedule so meals reach your hall or mess steaming hot.',
        descriptionBn: 'দুপুর ও রাতের আলাদা অর্ডার টাইম থাকায় খাবার রান্না শেষে গরম অবস্থাতেই পৌঁছে যায়।',
      },
    ],
    kitchenNoteEn: 'Kitchen Location: Beside KU Main Gate, Gollamari, Khulna · Visitors welcome by appointment.',
    kitchenNoteBn: 'কিচেন লোকেশন: খুলনা বিশ্ববিদ্যালয় মেইন গেট সংলগ্ন, গল্লামারী, খুলনা।',
    founderSignoffEn: 'Team Ghoroa Kitchen',
    founderSignoffBn: 'টিম ঘরোয়া কিচেন',
  };
}

export function createDefaultCategories(): MenuCategoryConfig[] {
  return [
    { id: 'cat-rice', slug: 'rice', nameEn: 'Rice & Polao', nameBn: 'ভাত ও পোলাও', sortOrder: 1, active: true },
    { id: 'cat-beef', slug: 'beef', nameEn: 'Beef', nameBn: 'গরুর মাংস', sortOrder: 2, active: true },
    { id: 'cat-chicken', slug: 'chicken', nameEn: 'Chicken', nameBn: 'মুরগির মাংস', sortOrder: 3, active: true },
    { id: 'cat-fish', slug: 'fish', nameEn: 'Fish', nameBn: 'মাছ', sortOrder: 4, active: true },
    { id: 'cat-dal-bhorta', slug: 'dal_bhorta', nameEn: 'Dal & Bhorta', nameBn: 'ডাল ও ভর্তা', sortOrder: 5, active: true },
    { id: 'cat-egg-side', slug: 'egg_side', nameEn: 'Eggs & Sides', nameBn: 'ডিম ও অন্যান্য', sortOrder: 6, active: true },
    { id: 'cat-feast', slug: 'feast', nameEn: 'Special Feast', nameBn: 'স্পেশাল ফিস্ট', sortOrder: 7, active: true },
  ];
}

export function createDefaultKitchenFormulas(): KitchenFormulaConfig {
  return {
    bufferPercent: 5,
    byDish: {
      'item-rice': [
        { id: 'ing-rice-1', nameEn: 'Miniket Raw Rice', nameBn: 'মিনিকেট চাল', amountPerUnit: 150, unit: 'g' },
      ],
      'item-polao': [
        { id: 'ing-polao-1', nameEn: 'Chinigura Raw Rice', nameBn: 'চিনিগুঁড়া চাল', amountPerUnit: 160, unit: 'g' },
        { id: 'ing-polao-2', nameEn: 'Cooking Oil / Ghee', nameBn: 'তেল ও ঘি', amountPerUnit: 15, unit: 'ml' },
      ],
      'item-beef': [
        { id: 'ing-beef-1', nameEn: 'Raw Beef', nameBn: 'কাঁচা গরুর মাংস', amountPerUnit: 140, unit: 'g' },
        { id: 'ing-beef-2', nameEn: 'Potato', nameBn: 'আলু', amountPerUnit: 35, unit: 'g' },
        { id: 'ing-beef-3', nameEn: 'Onion & Spice Base', nameBn: 'পেঁয়াজ ও মসলা', amountPerUnit: 25, unit: 'g' },
        { id: 'ing-beef-4', nameEn: 'Cooking Oil', nameBn: 'সয়াবিন তেল', amountPerUnit: 12, unit: 'ml' },
      ],
      'item-rui': [
        { id: 'ing-rui-1', nameEn: 'Fresh Rui Fish', nameBn: 'তাজা রুই মাছ', amountPerUnit: 120, unit: 'g' },
        { id: 'ing-rui-2', nameEn: 'Onion & Tomato Base', nameBn: 'পেঁয়াজ ও টমেটো', amountPerUnit: 25, unit: 'g' },
        { id: 'ing-rui-3', nameEn: 'Cooking Oil', nameBn: 'সয়াবিন তেল', amountPerUnit: 12, unit: 'ml' },
      ],
      'item-chicken': [
        { id: 'ing-chk-1', nameEn: 'Sonali Chicken', nameBn: 'সোনালি মুরগি', amountPerUnit: 140, unit: 'g' },
        { id: 'ing-chk-2', nameEn: 'Potato', nameBn: 'আলু', amountPerUnit: 35, unit: 'g' },
        { id: 'ing-chk-3', nameEn: 'Cooking Oil', nameBn: 'সয়াবিন তেল', amountPerUnit: 12, unit: 'ml' },
      ],
      'item-dal': [
        { id: 'ing-dal-1', nameEn: 'Raw Mosur Dal', nameBn: 'মসুর ডাল', amountPerUnit: 35, unit: 'g' },
        { id: 'ing-dal-2', nameEn: 'Cooking Oil', nameBn: 'সয়াবিন তেল', amountPerUnit: 5, unit: 'ml' },
      ],
      'item-bhorta': [
        { id: 'ing-bhr-1', nameEn: 'Potato', nameBn: 'আলু', amountPerUnit: 110, unit: 'g' },
        { id: 'ing-bhr-2', nameEn: 'Mustard Oil', nameBn: 'সরিষার তেল', amountPerUnit: 10, unit: 'ml' },
      ],
      'item-egg': [
        { id: 'ing-egg-1', nameEn: 'Farm Egg', nameBn: 'ডিম', amountPerUnit: 1, unit: 'pcs' },
        { id: 'ing-egg-2', nameEn: 'Onion & Tomato Base', nameBn: 'পেঁয়াজ ও টমেটো', amountPerUnit: 20, unit: 'g' },
        { id: 'ing-egg-3', nameEn: 'Cooking Oil', nameBn: 'সয়াবিন তেল', amountPerUnit: 8, unit: 'ml' },
      ],
    },
  };
}

export function createDefaultStandaloneMenu(slotIds: string[]): MenuItem[] {
  return [
    {
      id: 'item-rice',
      slotIds,
      nameEn: 'Steamed Miniket Rice',
      nameBn: 'সাদা মিনিকেট ভাত',
      description:
        'Fluffy, aromatic steamed Miniket rice cooked fresh for every batch and packed steaming hot.',
      descriptionBn:
        'প্রতি বেলায় তাজা রান্না করা ঝরঝরে সাদা মিনিকেট ভাত — গরম গরম ফয়েল প্যাকে পরিবেশন।',
      category: 'rice',
      photoUrl: '/images/meal_steamed_rice.jpg',
      unitType: 'plate',
      baseUnitPrice: 30,
      allowHalfStep: true,
      step: 0.5,
      minQuantity: 0.5,
      maxQuantity: 10,
      recommendedAmounts: [0.5, 1, 1.5, 2],
      packagingFee: 5,
      mandatoryAdvance: false,
      mandatoryAdvanceAmount: 0,
      active: true,
      variants: buildVariantsFromBase(30, 'plate', [0.5, 1, 1.5, 2], true, 1),
      riceModifiers: [],
      addOns: [],
    },
    {
      id: 'item-polao',
      slotIds,
      nameEn: 'Fragrant Plain Polao',
      nameBn: 'সুগন্ধি প্লেইন পোলাও',
      description:
        'Aromatic Chinigura rice polao gently cooked with pure ghee, whole cardamom, and golden crispy beresta.',
      descriptionBn:
        'খাঁটি ঘি, এলাচ আর সোনালি বেরেস্তায় রান্না করা চিনিগুঁড়া চালের ঝরঝরে প্লেইন পোলাও।',
      category: 'rice',
      photoUrl: '/images/meal_plain_polao.jpg',
      unitType: 'plate',
      baseUnitPrice: 60,
      allowHalfStep: true,
      step: 0.5,
      minQuantity: 0.5,
      maxQuantity: 10,
      recommendedAmounts: [0.5, 1, 1.5, 2],
      packagingFee: 5,
      mandatoryAdvance: false,
      mandatoryAdvanceAmount: 0,
      active: true,
      variants: buildVariantsFromBase(60, 'plate', [0.5, 1, 1.5, 2], true, 1),
      riceModifiers: [],
      addOns: [],
    },
    {
      id: 'item-beef',
      slotIds,
      nameEn: 'Homestyle Beef Bhuna',
      nameBn: 'গরুর মাংস ভুনা',
      description:
        'Slow-braised tender beef chunks cooked in rich roasted cumin, caramelized onion, and soft potato gravy.',
      descriptionBn:
        'ভাজা জিরা, পেঁয়াজ বেরেস্তা আর নরম আলু দিয়ে ধীরে ধীরে কষানো খাঁটি ঘরোয়া গরুর মাংস ভুনা।',
      category: 'beef',
      photoUrl: '/images/meal_beef_bhuna.jpg',
      unitType: 'piece',
      baseUnitPrice: 140,
      allowHalfStep: true,
      step: 0.5,
      minQuantity: 0.5,
      maxQuantity: 10,
      recommendedAmounts: [0.5, 1, 1.5, 2],
      packagingFee: 10,
      mandatoryAdvance: true,
      mandatoryAdvanceAmount: 50,
      active: true,
      variants: buildVariantsFromBase(140, 'piece', [0.5, 1, 1.5, 2], true, 1.5),
      riceModifiers: [],
      addOns: [],
    },
    {
      id: 'item-rui',
      slotIds,
      nameEn: 'Deshi Rui Fish Curry',
      nameBn: 'রুই মাছের দোপেঁয়াজা',
      description:
        'Fresh river Rui cutlets lightly seared and simmered in a light onion, ripe tomato, and coriander gravy.',
      descriptionBn:
        'তাজা নদীর রুই মাছ হালকা ভেজে পেঁয়াজ, পাকা টমেটো আর ধনেপাতার সুস্বাদু ঘরোয়া ঝোল।',
      category: 'fish',
      photoUrl: '/images/meal_rui_fish_curry.jpg',
      unitType: 'piece',
      baseUnitPrice: 100,
      allowHalfStep: true,
      step: 0.5,
      minQuantity: 0.5,
      maxQuantity: 10,
      recommendedAmounts: [0.5, 1, 1.5, 2],
      packagingFee: 10,
      mandatoryAdvance: false,
      mandatoryAdvanceAmount: 0,
      active: true,
      variants: buildVariantsFromBase(100, 'piece', [0.5, 1, 1.5, 2], true, 1),
      riceModifiers: [],
      addOns: [],
    },
    {
      id: 'item-chicken',
      slotIds,
      nameEn: 'Sonali Chicken Jhol',
      nameBn: 'সোনালি মুরগির ঝোল',
      description:
        'Comforting home-style Sonali chicken curry simmered with whole spices and melt-in-mouth potatoes.',
      descriptionBn:
        'আস্ত গরম মসলা আর নরম আলু দিয়ে তৈরি হালকা মসলার আরামদায়ক সোনালি মুরগির ঝোল।',
      category: 'chicken',
      photoUrl: '/images/meal_chicken_curry.jpg',
      unitType: 'piece',
      baseUnitPrice: 110,
      allowHalfStep: true,
      step: 0.5,
      minQuantity: 0.5,
      maxQuantity: 10,
      recommendedAmounts: [0.5, 1, 1.5, 2],
      packagingFee: 10,
      mandatoryAdvance: false,
      mandatoryAdvanceAmount: 0,
      active: true,
      variants: buildVariantsFromBase(110, 'piece', [0.5, 1, 1.5, 2], true, 1),
      riceModifiers: [],
      addOns: [],
    },
    {
      id: 'item-dal',
      slotIds,
      nameEn: 'Thick Mosur Dal',
      nameBn: 'ঘন মসুর ডাল',
      description:
        'Velvety red lentil dal tempered with garlic, crisp fried shallots, dried red chili, and fresh coriander.',
      descriptionBn:
        'রসুন, পেঁয়াজ ফোড়ন, শুকনো মরিচ আর ধনেপাতা দিয়ে রান্না করা ঘন ও সুস্বাদু মসুর ডাল।',
      category: 'dal_bhorta',
      photoUrl: '/images/meal_mosur_dal.jpg',
      unitType: 'bowl',
      baseUnitPrice: 20,
      allowHalfStep: true,
      step: 0.5,
      minQuantity: 0.5,
      maxQuantity: 10,
      recommendedAmounts: [0.5, 1, 1.5, 2],
      packagingFee: 5,
      mandatoryAdvance: false,
      mandatoryAdvanceAmount: 0,
      active: true,
      variants: buildVariantsFromBase(20, 'bowl', [0.5, 1, 1.5, 2], true, 1),
      riceModifiers: [],
      addOns: [],
    },
    {
      id: 'item-bhorta',
      slotIds,
      nameEn: 'Mustard Aloo Bhorta',
      nameBn: 'সরিষার তেলের আলু ভর্তা',
      description:
        'Hand-mashed boiled potatoes tossed with pungent pure mustard oil, roasted dry chili, and crisp red onion.',
      descriptionBn:
        'খাঁটি সরিষার তেল, পোড়া শুকনো মরিচ, কাঁচা পেঁয়াজ আর ধনেপাতায় মাখা ঐতিহ্যবাহী আলু ভর্তা।',
      category: 'dal_bhorta',
      photoUrl: '/images/meal_aloo_bhorta.jpg',
      unitType: 'plate',
      baseUnitPrice: 20,
      allowHalfStep: false,
      step: 1,
      minQuantity: 1,
      maxQuantity: 10,
      recommendedAmounts: [1, 2, 3],
      packagingFee: 5,
      mandatoryAdvance: false,
      mandatoryAdvanceAmount: 0,
      active: true,
      variants: buildVariantsFromBase(20, 'plate', [1, 2, 3], false, 1),
      riceModifiers: [],
      addOns: [],
    },
    {
      id: 'item-egg',
      slotIds,
      nameEn: 'Spiced Egg Bhuna',
      nameBn: 'ডিম ভুনা',
      description:
        'Whole farm-fresh boiled eggs lightly fried and simmered in a rich caramelized onion-tomato masala.',
      descriptionBn:
        'আস্ত ডিম হালকা ভেজে ঘন পেঁয়াজ ও টমেটোর মসলায় ভুনা — গরম ভাতের সাথে দারুণ মানায়।',
      category: 'egg_side',
      photoUrl: '/images/meal_egg_bhorta.jpg',
      unitType: 'piece',
      baseUnitPrice: 35,
      allowHalfStep: false,
      step: 1,
      minQuantity: 1,
      maxQuantity: 10,
      recommendedAmounts: [1, 2, 3],
      packagingFee: 5,
      mandatoryAdvance: false,
      mandatoryAdvanceAmount: 0,
      active: true,
      variants: buildVariantsFromBase(35, 'piece', [1, 2, 3], false, 1),
      riceModifiers: [],
      addOns: [],
    },
  ];
}

function createSeedState(): StoreState {
  const nowIso = new Date().toISOString();
  const ownerPassword = process.env.GHOROA_OWNER_PASSWORD?.trim() || '1234';

  const brand: BrandConfig = {
    brandName: 'ঘরোয়া',
    brandNameEn: 'Ghoroa',
    tagline: 'Fresh homemade campus meals cooked near KU Main Gate',
    logoUrl: '/icon.svg',
    accentColor: '#B45309',
    helpline: '01711-004422',
    announcement:
      'দুপুরের খাবারের অর্ডার চলছে — ৩+ বক্স অর্ডারে ডেলিভারি সম্পূর্ণ ফ্রি',
    announcementEn: 'Lunch pre-orders are open — Free delivery on 3+ meal packs',
    campusName: 'Khulna University (KU) Area',
    baseLat: 22.8022,
    baseLng: 89.534,
    hero: createDefaultHero(),
    story: createDefaultStory(),
    mfsAccounts: [
      {
        provider: 'bkash',
        label: 'bKash',
        number: '01711889900',
        accountType: 'Personal',
        active: true,
      },
      {
        provider: 'nagad',
        label: 'Nagad',
        number: '01819445566',
        accountType: 'Personal',
        active: true,
      },
      {
        provider: 'rocket',
        label: 'Rocket',
        number: '017118899004',
        accountType: 'Personal',
        active: true,
      },
    ],
    advancePolicy: {
      mode: 'threshold_fixed',
      thresholdAmount: 300,
      fixedAdvance: 50,
      percentAdvance: 25,
    },
    updatedAt: nowIso,
  };

  const zones: DeliveryZone[] = [
    {
      id: 'zone-h',
      code: 'H',
      name: 'KU Residential Halls',
      nameBn: 'খুলনা বিশ্ববিদ্যালয় হল এরিয়া',
      deliveryFee: 15,
      freeDeliveryMinBoxes: 3,
      active: true,
      sampleLat: 22.8014,
      sampleLng: 89.5329,
    },
    {
      id: 'zone-i',
      code: 'I',
      name: 'Islam Nagar Mess Road',
      nameBn: 'ইসলাম নগর মেস রোড',
      deliveryFee: 20,
      freeDeliveryMinBoxes: 3,
      active: true,
      sampleLat: 22.8058,
      sampleLng: 89.5378,
    },
    {
      id: 'zone-g',
      code: 'G',
      name: 'Gollamari & Moyur Bridge',
      nameBn: 'গল্লামারী ও ময়ূর ব্রিজ',
      deliveryFee: 20,
      freeDeliveryMinBoxes: 3,
      active: true,
      sampleLat: 22.8042,
      sampleLng: 89.5418,
    },
    {
      id: 'zone-n',
      code: 'N',
      name: 'Nirala & Sher-e-Bangla Rd',
      nameBn: 'নিরালা ও শের-ই-বাংলা রোড',
      deliveryFee: 25,
      freeDeliveryMinBoxes: 3,
      active: true,
      sampleLat: 22.8096,
      sampleLng: 89.5494,
    },
  ];

  const slots: MealSlot[] = [
    {
      id: 'slot-lunch',
      title: "Today's Lunch",
      titleBn: 'দুপুরের খাবার',
      mealType: 'lunch',
      status: 'open',
      cutoffIso: makeIsoOffset(155),
      deliveryWindow: '1:15 PM – 2:15 PM',
      deliveryStartTime: '13:15',
      deliveryEndTime: '14:15',
      closedByCutoff: false,
      maxCapacity: 50,
      bookedPlates: 12,
      zoneCounters: { H: 2, I: 4, G: 2, N: 1 },
    },
    {
      id: 'slot-dinner',
      title: "Tonight's Dinner",
      titleBn: 'রাতের খাবার',
      mealType: 'dinner',
      status: 'open',
      cutoffIso: makeIsoOffset(440),
      deliveryWindow: '8:15 PM – 9:30 PM',
      deliveryStartTime: '20:15',
      deliveryEndTime: '21:30',
      closedByCutoff: false,
      maxCapacity: 45,
      bookedPlates: 4,
      zoneCounters: { H: 1, I: 1, G: 0, N: 0 },
    },
  ];

  const categories = createDefaultCategories();
  const menuItems = createDefaultStandaloneMenu(['slot-lunch', 'slot-dinner']);
  const kitchenFormulas = createDefaultKitchenFormulas();

  const staffUsers: StaffUser[] = [
    {
      id: 'staff-owner',
      name: 'Muntasir Owner',
      username: 'owner',
      email: 'owner@ghoroa.app',
      role: 'owner',
      passwordHash: hashPassword(ownerPassword),
      active: true,
      createdAt: makeIsoOffset(-43200),
    },
    {
      id: 'staff-manager',
      name: 'Farhan Manager',
      username: 'manager',
      email: 'manager@ghoroa.app',
      role: 'manager',
      passwordHash: hashPassword('1234'),
      active: true,
      createdAt: makeIsoOffset(-28800),
    },
    {
      id: 'staff-kitchen',
      name: 'Kamrul Head Chef',
      username: 'kitchen',
      email: 'kitchen@ghoroa.app',
      role: 'kitchen_staff',
      passwordHash: hashPassword('1234'),
      active: true,
      createdAt: makeIsoOffset(-20000),
    },
  ];

  const riders: RiderAccount[] = [
    {
      id: 'rider-1',
      name: 'Rakib Hasan',
      phone: '01755223344',
      username: 'rider1',
      passwordHash: hashPassword('1234'),
      active: true,
      commissionPerDelivery: 20,
      shiftBonus: 80,
      assignedZoneCodes: ['H', 'I'],
      liveLocation: {
        lat: 22.8028,
        lng: 89.5352,
        accuracy: 18,
        updatedAt: makeIsoOffset(-1),
        sharing: true,
      },
      createdAt: makeIsoOffset(-30000),
    },
    {
      id: 'rider-2',
      name: 'Sajjad Mia',
      phone: '01911667788',
      username: 'rider2',
      passwordHash: hashPassword('1234'),
      active: true,
      commissionPerDelivery: 22,
      shiftBonus: 100,
      assignedZoneCodes: ['G', 'N'],
      liveLocation: {
        lat: 22.8041,
        lng: 89.5405,
        accuracy: 22,
        updatedAt: makeIsoOffset(-2),
        sharing: true,
      },
      createdAt: makeIsoOffset(-25000),
    },
  ];

  const customers: Record<string, CustomerProfile> = {
    '01712345678': {
      phone: '01712345678',
      name: 'Tanvir Ahmed',
      zoneCode: 'I',
      messAddress: 'Bismillah Student Mess, Lane 3, Islam Nagar',
      floorRoom: '3rd Floor, Room 304',
      riskLevel: 'trusted',
      forceAdvance: false,
      deliveredCount: 14,
      ghostedCount: 0,
      totalSpent: 3420,
      pastPins: [
        { lat: 22.8061, lng: 89.5381, label: 'Bismillah Mess Gate', at: makeIsoOffset(-1440) },
      ],
      adminNotes: 'Regular CSE 3rd year student. Always picks up calls on time.',
      lastOrderId: 'ord-ku-1001',
      createdAt: makeIsoOffset(-40000),
      updatedAt: makeIsoOffset(-20),
    },
    '01815223344': {
      phone: '01815223344',
      name: 'Nafisa Rahman',
      zoneCode: 'H',
      messAddress: 'Bangamata Begum Fazilatunnesa Mujib Hall',
      floorRoom: 'Main Gate Pickup',
      riskLevel: 'trusted',
      forceAdvance: false,
      deliveredCount: 9,
      ghostedCount: 0,
      totalSpent: 2145,
      pastPins: [
        { lat: 22.8009, lng: 89.5322, label: 'Bangamata Hall Gate', at: makeIsoOffset(-2880) },
      ],
      adminNotes: 'Usually orders 2-3 boxes with roommates.',
      lastOrderId: 'ord-ku-1002',
      createdAt: makeIsoOffset(-32000),
      updatedAt: makeIsoOffset(-35),
    },
    '01922445566': {
      phone: '01922445566',
      name: 'Mahfuzur Islam',
      zoneCode: 'G',
      messAddress: 'Gollamari Bazar Mor, Beside Pharmacy',
      floorRoom: '2nd Floor, Flat 2B',
      riskLevel: 'medium',
      forceAdvance: false,
      deliveredCount: 3,
      ghostedCount: 1,
      totalSpent: 640,
      pastPins: [
        { lat: 22.8045, lng: 89.5421, label: 'Gollamari Pharmacy Gate', at: makeIsoOffset(-4320) },
      ],
      adminNotes: 'Missed one COD call last week; monitor.',
      lastOrderId: 'ord-ku-1005',
      createdAt: makeIsoOffset(-14000),
      updatedAt: makeIsoOffset(-15),
    },
    '01688990011': {
      phone: '01688990011',
      name: 'Rafiul Karim',
      zoneCode: 'N',
      messAddress: 'Nirala Road 14, Student Flat',
      floorRoom: '4th Floor',
      riskLevel: 'high',
      forceAdvance: true,
      deliveredCount: 1,
      ghostedCount: 3,
      totalSpent: 195,
      pastPins: [
        { lat: 22.8099, lng: 89.5498, label: 'Nirala Road 14', at: makeIsoOffset(-7200) },
      ],
      adminNotes: 'Switched phone off 3 times on COD. Require 100% MFS advance.',
      lastOrderId: 'ord-ku-1006',
      createdAt: makeIsoOffset(-22000),
      updatedAt: makeIsoOffset(-8),
    },
    '01799001122': {
      phone: '01799001122',
      name: 'Blocked Caller',
      zoneCode: 'I',
      messAddress: 'Unknown Mess',
      floorRoom: '1st Floor',
      riskLevel: 'blacklisted',
      forceAdvance: true,
      deliveredCount: 0,
      ghostedCount: 4,
      totalSpent: 0,
      pastPins: [],
      adminNotes: 'Repeated prank orders. Permanently blocked.',
      createdAt: makeIsoOffset(-18000),
      updatedAt: makeIsoOffset(-5000),
    },
    '01733445511': {
      phone: '01733445511',
      name: 'Ashikur Chowdhury',
      zoneCode: 'H',
      messAddress: 'Khan Jahan Ali Hall, KU',
      floorRoom: 'Block B, Room 214',
      riskLevel: 'trusted',
      forceAdvance: false,
      deliveredCount: 6,
      ghostedCount: 0,
      totalSpent: 1320,
      pastPins: [
        { lat: 22.8017, lng: 89.5334, label: 'Khan Jahan Ali Hall Gate', at: makeIsoOffset(-1200) },
      ],
      adminNotes: 'Prefers less spicy gravy.',
      lastOrderId: 'ord-ku-1003',
      createdAt: makeIsoOffset(-15000),
      updatedAt: makeIsoOffset(-40),
    },
    '01766112233': {
      phone: '01766112233',
      name: 'Sabbir Hossain',
      zoneCode: 'I',
      messAddress: 'Shapla Mess, Islam Nagar Mosque Lane',
      floorRoom: '2nd Floor, North Room',
      riskLevel: 'new',
      forceAdvance: false,
      deliveredCount: 1,
      ghostedCount: 0,
      totalSpent: 285,
      pastPins: [{ lat: 22.8054, lng: 89.5372, label: 'Shapla Mess', at: makeIsoOffset(-48) }],
      adminNotes: '',
      lastOrderId: 'ord-ku-1004',
      createdAt: makeIsoOffset(-48),
      updatedAt: makeIsoOffset(-48),
    },
    '01744556677': {
      phone: '01744556677',
      name: 'Mehedi Hasan',
      zoneCode: 'I',
      messAddress: 'Madina Student Mess, Islam Nagar',
      floorRoom: '1st Floor, Room 102',
      riskLevel: 'new',
      forceAdvance: false,
      deliveredCount: 2,
      ghostedCount: 0,
      totalSpent: 540,
      pastPins: [{ lat: 22.8065, lng: 89.5389, label: 'Madina Mess', at: makeIsoOffset(-26) }],
      adminNotes: '',
      lastOrderId: 'ord-ku-1007',
      createdAt: makeIsoOffset(-400),
      updatedAt: makeIsoOffset(-26),
    },
    '01955443322': {
      phone: '01955443322',
      name: 'Sadia Afrin',
      zoneCode: 'G',
      messAddress: 'Moyur View Apartment, Gollamari',
      floorRoom: '3rd Floor, 3A',
      riskLevel: 'trusted',
      forceAdvance: false,
      deliveredCount: 5,
      ghostedCount: 0,
      totalSpent: 1080,
      pastPins: [{ lat: 22.8038, lng: 89.5411, label: 'Moyur View Apt', at: makeIsoOffset(-44) }],
      adminNotes: '',
      lastOrderId: 'ord-ku-1009',
      createdAt: makeIsoOffset(-9000),
      updatedAt: makeIsoOffset(-44),
    },
  };

  const orders: OrderRecord[] = [
    {
      id: 'ord-ku-1001',
      boxToken: '#I-01',
      slotId: 'slot-lunch',
      slotTitle: "Today's Lunch",
      customerName: 'Tanvir Ahmed',
      customerPhone: '01712345678',
      zoneCode: 'I',
      zoneName: 'Islam Nagar Mess Road',
      messAddress: 'Bismillah Student Mess, Lane 3, Islam Nagar',
      floorRoom: '3rd Floor, Room 304',
      kitchenNote: 'Less spicy',
      deliveryNote: 'মসজিদ গলির শেষ বাড়ির লাল গেটে কল দেবেন',
      lat: 22.8061,
      lng: 89.5381,
      items: [
        {
          menuItemId: 'item-beef',
          menuItemNameEn: 'Homestyle Beef Bhuna',
          menuItemNameBn: 'গরুর মাংস ভুনা',
          category: 'beef',
          unitType: 'piece',
          baseUnitPrice: 140,
          pieces: 1.5,
          pieceLabelEn: '1.5 pcs',
          pieceLabelBn: '১.৫ পিস',
          riceModifierId: '',
          riceLabelEn: '',
          riceLabelBn: '',
          riceGrams: 0,
          addOnIds: [],
          addOnLabels: [],
          quantity: 1,
          unitPrice: 210,
          lineTotal: 210,
        },
        {
          menuItemId: 'item-rice',
          menuItemNameEn: 'Steamed Miniket Rice',
          menuItemNameBn: 'সাদা মিনিকেট ভাত',
          category: 'rice',
          unitType: 'plate',
          baseUnitPrice: 30,
          pieces: 1,
          pieceLabelEn: '1 plate',
          pieceLabelBn: '১ প্লেট',
          riceModifierId: '',
          riceLabelEn: '',
          riceLabelBn: '',
          riceGrams: 0,
          addOnIds: [],
          addOnLabels: [],
          quantity: 1,
          unitPrice: 30,
          lineTotal: 30,
        },
      ],
      totalBoxes: 2,
      subtotal: 240,
      packagingFee: 15,
      deliveryFee: 20,
      freeDeliveryApplied: false,
      totalAmount: 275,
      advanceRequired: 50,
      advancePaid: 100,
      codDue: 175,
      mfsProvider: 'bkash',
      mfsSenderNumber: '01712345678',
      mfsTrxId: 'BKS9A4X21P',
      paymentStatus: 'verified',
      orderStatus: 'delivered',
      refundStatus: 'none',
      assignedRiderId: 'rider-1',
      assignedRiderName: 'Rakib Hasan',
      cashCollectedByRider: 175,
      placedAt: makeIsoOffset(-95),
      approvedAt: makeIsoOffset(-85),
      packedAt: makeIsoOffset(-60),
      deliveredAt: makeIsoOffset(-22),
      warningFlags: [],
    },
    {
      id: 'ord-ku-1002',
      boxToken: '#H-01',
      slotId: 'slot-lunch',
      slotTitle: "Today's Lunch",
      customerName: 'Nafisa Rahman',
      customerPhone: '01815223344',
      zoneCode: 'H',
      zoneName: 'KU Residential Halls',
      messAddress: 'Bangamata Begum Fazilatunnesa Mujib Hall',
      floorRoom: 'Main Gate Pickup',
      kitchenNote: '',
      deliveryNote: 'হলের মেইন গেটে গার্ড মামার কাছে রেখে কল দিলেই নামব',
      lat: 22.8009,
      lng: 89.5322,
      items: [
        {
          menuItemId: 'item-beef',
          menuItemNameEn: 'Homestyle Beef Bhuna',
          menuItemNameBn: 'গরুর মাংস ভুনা',
          category: 'beef',
          unitType: 'piece',
          baseUnitPrice: 140,
          pieces: 1.5,
          pieceLabelEn: '1.5 pcs',
          pieceLabelBn: '১.৫ পিস',
          riceModifierId: '',
          riceLabelEn: '',
          riceLabelBn: '',
          riceGrams: 0,
          addOnIds: [],
          addOnLabels: [],
          quantity: 2,
          unitPrice: 210,
          lineTotal: 420,
        },
        {
          menuItemId: 'item-rice',
          menuItemNameEn: 'Steamed Miniket Rice',
          menuItemNameBn: 'সাদা মিনিকেট ভাত',
          category: 'rice',
          unitType: 'plate',
          baseUnitPrice: 30,
          pieces: 2,
          pieceLabelEn: '2 plates',
          pieceLabelBn: '২ প্লেট',
          riceModifierId: '',
          riceLabelEn: '',
          riceLabelBn: '',
          riceGrams: 0,
          addOnIds: [],
          addOnLabels: [],
          quantity: 1,
          unitPrice: 60,
          lineTotal: 60,
        },
        {
          menuItemId: 'item-dal',
          menuItemNameEn: 'Thick Mosur Dal',
          menuItemNameBn: 'ঘন মসুর ডাল',
          category: 'dal_bhorta',
          unitType: 'bowl',
          baseUnitPrice: 20,
          pieces: 1,
          pieceLabelEn: '1 bowl',
          pieceLabelBn: '১ বাটি',
          riceModifierId: '',
          riceLabelEn: '',
          riceLabelBn: '',
          riceGrams: 0,
          addOnIds: [],
          addOnLabels: [],
          quantity: 1,
          unitPrice: 20,
          lineTotal: 20,
        },
      ],
      totalBoxes: 3,
      subtotal: 500,
      packagingFee: 30,
      deliveryFee: 0,
      freeDeliveryApplied: true,
      totalAmount: 530,
      advanceRequired: 50,
      advancePaid: 200,
      codDue: 330,
      mfsProvider: 'nagad',
      mfsSenderNumber: '01815223344',
      mfsTrxId: 'NGD7720KLP',
      paymentStatus: 'verified',
      orderStatus: 'out_for_delivery',
      refundStatus: 'none',
      assignedRiderId: 'rider-1',
      assignedRiderName: 'Rakib Hasan',
      placedAt: makeIsoOffset(-72),
      approvedAt: makeIsoOffset(-64),
      packedAt: makeIsoOffset(-38),
      warningFlags: [],
    },
    {
      id: 'ord-ku-1003',
      boxToken: '#H-02',
      slotId: 'slot-lunch',
      slotTitle: "Today's Lunch",
      customerName: 'Ashikur Chowdhury',
      customerPhone: '01733445511',
      zoneCode: 'H',
      zoneName: 'KU Residential Halls',
      messAddress: 'Khan Jahan Ali Hall, KU',
      floorRoom: 'Block B, Room 214',
      kitchenNote: 'Extra gravy',
      deliveryNote: 'পুকুর পাড়ের সাইড গেটে এসে মিসকল দেবেন',
      lat: 22.8017,
      lng: 89.5334,
      items: [
        {
          menuItemId: 'item-chicken',
          menuItemNameEn: 'Sonali Chicken Jhol',
          menuItemNameBn: 'সোনালি মুরগির ঝোল',
          category: 'chicken',
          unitType: 'piece',
          baseUnitPrice: 110,
          pieces: 1.5,
          pieceLabelEn: '1.5 pcs',
          pieceLabelBn: '১.৫ পিস',
          riceModifierId: '',
          riceLabelEn: '',
          riceLabelBn: '',
          riceGrams: 0,
          addOnIds: [],
          addOnLabels: [],
          quantity: 1,
          unitPrice: 165,
          lineTotal: 165,
        },
        {
          menuItemId: 'item-rice',
          menuItemNameEn: 'Steamed Miniket Rice',
          menuItemNameBn: 'সাদা মিনিকেট ভাত',
          category: 'rice',
          unitType: 'plate',
          baseUnitPrice: 30,
          pieces: 1.5,
          pieceLabelEn: '1.5 plates',
          pieceLabelBn: '১.৫ প্লেট',
          riceModifierId: '',
          riceLabelEn: '',
          riceLabelBn: '',
          riceGrams: 0,
          addOnIds: [],
          addOnLabels: [],
          quantity: 1,
          unitPrice: 45,
          lineTotal: 45,
        },
      ],
      totalBoxes: 2,
      subtotal: 210,
      packagingFee: 15,
      deliveryFee: 15,
      freeDeliveryApplied: false,
      totalAmount: 240,
      advanceRequired: 0,
      advancePaid: 0,
      codDue: 240,
      paymentStatus: 'cod_only',
      orderStatus: 'out_for_delivery',
      refundStatus: 'none',
      assignedRiderId: 'rider-1',
      assignedRiderName: 'Rakib Hasan',
      placedAt: makeIsoOffset(-55),
      approvedAt: makeIsoOffset(-49),
      packedAt: makeIsoOffset(-29),
      warningFlags: [],
    },
    {
      id: 'ord-ku-1004',
      boxToken: '#I-02',
      slotId: 'slot-lunch',
      slotTitle: "Today's Lunch",
      customerName: 'Sabbir Hossain',
      customerPhone: '01766112233',
      zoneCode: 'I',
      zoneName: 'Islam Nagar Mess Road',
      messAddress: 'Shapla Mess, Islam Nagar Mosque Lane',
      floorRoom: '2nd Floor, North Room',
      kitchenNote: '',
      deliveryNote: 'নিচতলার চায়ের দোকানের পাশে এসে কল দিন, নিজে নেমে নেব',
      lat: 22.8054,
      lng: 89.5372,
      items: [
        {
          menuItemId: 'item-rui',
          menuItemNameEn: 'Deshi Rui Fish Curry',
          menuItemNameBn: 'রুই মাছের দোপেঁয়াজা',
          category: 'fish',
          unitType: 'piece',
          baseUnitPrice: 100,
          pieces: 2,
          pieceLabelEn: '2 pcs',
          pieceLabelBn: '২ পিস',
          riceModifierId: '',
          riceLabelEn: '',
          riceLabelBn: '',
          riceGrams: 0,
          addOnIds: [],
          addOnLabels: [],
          quantity: 1,
          unitPrice: 200,
          lineTotal: 200,
        },
        {
          menuItemId: 'item-rice',
          menuItemNameEn: 'Steamed Miniket Rice',
          menuItemNameBn: 'সাদা মিনিকেট ভাত',
          category: 'rice',
          unitType: 'plate',
          baseUnitPrice: 30,
          pieces: 1,
          pieceLabelEn: '1 plate',
          pieceLabelBn: '১ প্লেট',
          riceModifierId: '',
          riceLabelEn: '',
          riceLabelBn: '',
          riceGrams: 0,
          addOnIds: [],
          addOnLabels: [],
          quantity: 1,
          unitPrice: 30,
          lineTotal: 30,
        },
        {
          menuItemId: 'item-bhorta',
          menuItemNameEn: 'Mustard Aloo Bhorta',
          menuItemNameBn: 'সরিষার তেলের আলু ভর্তা',
          category: 'dal_bhorta',
          unitType: 'plate',
          baseUnitPrice: 20,
          pieces: 1,
          pieceLabelEn: '1 plate',
          pieceLabelBn: '১ প্লেট',
          riceModifierId: '',
          riceLabelEn: '',
          riceLabelBn: '',
          riceGrams: 0,
          addOnIds: [],
          addOnLabels: [],
          quantity: 1,
          unitPrice: 20,
          lineTotal: 20,
        },
      ],
      totalBoxes: 2,
      subtotal: 250,
      packagingFee: 20,
      deliveryFee: 20,
      freeDeliveryApplied: false,
      totalAmount: 290,
      advanceRequired: 0,
      advancePaid: 290,
      codDue: 0,
      mfsProvider: 'bkash',
      mfsSenderNumber: '01766112233',
      mfsTrxId: 'BKS4M88Q11',
      paymentStatus: 'verified',
      orderStatus: 'out_for_delivery',
      refundStatus: 'none',
      assignedRiderId: 'rider-1',
      assignedRiderName: 'Rakib Hasan',
      placedAt: makeIsoOffset(-48),
      approvedAt: makeIsoOffset(-42),
      packedAt: makeIsoOffset(-24),
      warningFlags: [],
    },
    {
      id: 'ord-ku-1007',
      boxToken: '#I-03',
      slotId: 'slot-lunch',
      slotTitle: "Today's Lunch",
      customerName: 'Mehedi Hasan',
      customerPhone: '01744556677',
      zoneCode: 'I',
      zoneName: 'Islam Nagar Mess Road',
      messAddress: 'Madina Student Mess, Islam Nagar',
      floorRoom: '1st Floor, Room 102',
      kitchenNote: 'Less spicy',
      deliveryNote: 'ইসলাম নগর কাঁচাবাজার মোড় পার হয়ে ডানপাশের ২য় বিল্ডিং',
      lat: 22.8072,
      lng: 89.5396,
      items: [
        {
          menuItemId: 'item-chicken',
          menuItemNameEn: 'Sonali Chicken Jhol',
          menuItemNameBn: 'সোনালি মুরগির ঝোল',
          category: 'chicken',
          unitType: 'piece',
          baseUnitPrice: 110,
          pieces: 1,
          pieceLabelEn: '1 pc',
          pieceLabelBn: '১ পিস',
          riceModifierId: '',
          riceLabelEn: '',
          riceLabelBn: '',
          riceGrams: 0,
          addOnIds: [],
          addOnLabels: [],
          quantity: 1,
          unitPrice: 110,
          lineTotal: 110,
        },
        {
          menuItemId: 'item-egg',
          menuItemNameEn: 'Spiced Egg Bhuna',
          menuItemNameBn: 'ডিম ভুনা',
          category: 'egg_side',
          unitType: 'piece',
          baseUnitPrice: 35,
          pieces: 2,
          pieceLabelEn: '2 pcs',
          pieceLabelBn: '২ পিস',
          riceModifierId: '',
          riceLabelEn: '',
          riceLabelBn: '',
          riceGrams: 0,
          addOnIds: [],
          addOnLabels: [],
          quantity: 1,
          unitPrice: 70,
          lineTotal: 70,
        },
      ],
      totalBoxes: 2,
      subtotal: 180,
      packagingFee: 15,
      deliveryFee: 20,
      freeDeliveryApplied: false,
      totalAmount: 215,
      advanceRequired: 0,
      advancePaid: 50,
      codDue: 165,
      mfsProvider: 'bkash',
      mfsSenderNumber: '01744556677',
      mfsTrxId: 'BKS88P21M0',
      paymentStatus: 'verified',
      orderStatus: 'out_for_delivery',
      refundStatus: 'none',
      assignedRiderId: 'rider-1',
      assignedRiderName: 'Rakib Hasan',
      placedAt: makeIsoOffset(-26),
      approvedAt: makeIsoOffset(-20),
      packedAt: makeIsoOffset(-12),
      warningFlags: [],
    },
    {
      id: 'ord-ku-1005',
      boxToken: '#G-01',
      slotId: 'slot-lunch',
      slotTitle: "Today's Lunch",
      customerName: 'Mahfuzur Islam',
      customerPhone: '01922445566',
      zoneCode: 'G',
      zoneName: 'Gollamari & Moyur Bridge',
      messAddress: 'Gollamari Bazar Mor, Beside Pharmacy',
      floorRoom: '2nd Floor, Flat 2B',
      kitchenNote: 'Extra gravy',
      deliveryNote: 'ফার্মেসির পাশের সিঁড়ি দিয়ে ২য় তলায় এসে বেল দেবেন',
      lat: 22.8045,
      lng: 89.5421,
      items: [
        {
          menuItemId: 'item-beef',
          menuItemNameEn: 'Homestyle Beef Bhuna',
          menuItemNameBn: 'গরুর মাংস ভুনা',
          category: 'beef',
          unitType: 'piece',
          baseUnitPrice: 140,
          pieces: 2,
          pieceLabelEn: '2 pcs',
          pieceLabelBn: '২ পিস',
          riceModifierId: '',
          riceLabelEn: '',
          riceLabelBn: '',
          riceGrams: 0,
          addOnIds: [],
          addOnLabels: [],
          quantity: 1,
          unitPrice: 280,
          lineTotal: 280,
        },
        {
          menuItemId: 'item-polao',
          menuItemNameEn: 'Fragrant Plain Polao',
          menuItemNameBn: 'সুগন্ধি প্লেইন পোলাও',
          category: 'rice',
          unitType: 'plate',
          baseUnitPrice: 60,
          pieces: 1,
          pieceLabelEn: '1 plate',
          pieceLabelBn: '১ প্লেট',
          riceModifierId: '',
          riceLabelEn: '',
          riceLabelBn: '',
          riceGrams: 0,
          addOnIds: [],
          addOnLabels: [],
          quantity: 1,
          unitPrice: 60,
          lineTotal: 60,
        },
      ],
      totalBoxes: 2,
      subtotal: 340,
      packagingFee: 15,
      deliveryFee: 20,
      freeDeliveryApplied: false,
      totalAmount: 375,
      advanceRequired: 50,
      advancePaid: 50,
      codDue: 325,
      mfsProvider: 'bkash',
      mfsSenderNumber: '01922445566',
      mfsTrxId: 'BKS2K91Z04',
      paymentStatus: 'pending_verify',
      orderStatus: 'pending',
      refundStatus: 'none',
      placedAt: makeIsoOffset(-2),
      warningFlags: [],
    },
    {
      id: 'ord-ku-1006',
      boxToken: '#N-01',
      slotId: 'slot-lunch',
      slotTitle: "Today's Lunch",
      customerName: 'Rafiul Karim',
      customerPhone: '01688990011',
      zoneCode: 'N',
      zoneName: 'Nirala & Sher-e-Bangla Rd',
      messAddress: 'Nirala Road 14, Student Flat',
      floorRoom: '4th Floor',
      kitchenNote: '',
      deliveryNote: 'Ring bell twice at main gate',
      lat: 22.8099,
      lng: 89.5498,
      items: [
        {
          menuItemId: 'item-beef',
          menuItemNameEn: 'Homestyle Beef Bhuna',
          menuItemNameBn: 'গরুর মাংস ভুনা',
          category: 'beef',
          unitType: 'piece',
          baseUnitPrice: 140,
          pieces: 1,
          pieceLabelEn: '1 pc',
          pieceLabelBn: '১ পিস',
          riceModifierId: '',
          riceLabelEn: '',
          riceLabelBn: '',
          riceGrams: 0,
          addOnIds: [],
          addOnLabels: [],
          quantity: 1,
          unitPrice: 140,
          lineTotal: 140,
        },
      ],
      totalBoxes: 1,
      subtotal: 140,
      packagingFee: 10,
      deliveryFee: 25,
      freeDeliveryApplied: false,
      totalAmount: 175,
      advanceRequired: 175,
      advancePaid: 150,
      codDue: 25,
      mfsProvider: 'nagad',
      mfsSenderNumber: '01688990011',
      mfsTrxId: 'NGD1109W77',
      paymentStatus: 'pending_verify',
      orderStatus: 'pending',
      refundStatus: 'none',
      placedAt: makeIsoOffset(-9),
      warningFlags: ['High-Risk Phone (3 prior ghosted)', 'Amount mismatch: paid ৳150 vs required ৳175'],
    },
    {
      id: 'ord-ku-1009',
      boxToken: '#G-02',
      slotId: 'slot-lunch',
      slotTitle: "Today's Lunch",
      customerName: 'Sadia Afrin',
      customerPhone: '01955443322',
      zoneCode: 'G',
      zoneName: 'Gollamari & Moyur Bridge',
      messAddress: 'Moyur View Apartment, Gollamari',
      floorRoom: '3rd Floor, 3A',
      kitchenNote: '',
      deliveryNote: 'লিফটে ৩ তলায় এসে কল দেবেন',
      lat: 22.8038,
      lng: 89.5411,
      items: [
        {
          menuItemId: 'item-rui',
          menuItemNameEn: 'Deshi Rui Fish Curry',
          menuItemNameBn: 'রুই মাছের দোপেঁয়াজা',
          category: 'fish',
          unitType: 'piece',
          baseUnitPrice: 100,
          pieces: 1.5,
          pieceLabelEn: '1.5 pcs',
          pieceLabelBn: '১.৫ পিস',
          riceModifierId: '',
          riceLabelEn: '',
          riceLabelBn: '',
          riceGrams: 0,
          addOnIds: [],
          addOnLabels: [],
          quantity: 1,
          unitPrice: 150,
          lineTotal: 150,
        },
        {
          menuItemId: 'item-rice',
          menuItemNameEn: 'Steamed Miniket Rice',
          menuItemNameBn: 'সাদা মিনিকেট ভাত',
          category: 'rice',
          unitType: 'plate',
          baseUnitPrice: 30,
          pieces: 1,
          pieceLabelEn: '1 plate',
          pieceLabelBn: '১ প্লেট',
          riceModifierId: '',
          riceLabelEn: '',
          riceLabelBn: '',
          riceGrams: 0,
          addOnIds: [],
          addOnLabels: [],
          quantity: 1,
          unitPrice: 30,
          lineTotal: 30,
        },
      ],
      totalBoxes: 2,
      subtotal: 180,
      packagingFee: 15,
      deliveryFee: 20,
      freeDeliveryApplied: false,
      totalAmount: 215,
      advanceRequired: 0,
      advancePaid: 0,
      codDue: 215,
      paymentStatus: 'cod_only',
      orderStatus: 'out_for_delivery',
      refundStatus: 'none',
      assignedRiderId: 'rider-2',
      assignedRiderName: 'Sajjad Mia',
      placedAt: makeIsoOffset(-44),
      approvedAt: makeIsoOffset(-39),
      packedAt: makeIsoOffset(-19),
      warningFlags: [],
    },
  ];

  const usedTrxIds: StoreState['usedTrxIds'] = {};
  for (const ord of orders) {
    if (ord.mfsTrxId) {
      usedTrxIds[ord.mfsTrxId.toUpperCase()] = {
        orderId: ord.id,
        boxToken: ord.boxToken,
        placedAt: ord.placedAt,
        amount: ord.advancePaid,
      };
    }
  }

  const today = getTodayDateStr(0);
  const expenses: DailyExpense[] = [
    {
      id: 'exp-1',
      date: today,
      category: 'bazaar',
      title: 'Gollamari Morning Bazaar — Beef 2.5kg, Rui 2kg, Sonali Chicken & Spices',
      amount: 1450,
      notes: 'Cash purchase at 6:30 AM',
      createdBy: 'Muntasir Owner',
      createdAt: makeIsoOffset(-360),
    },
    {
      id: 'exp-2',
      date: today,
      category: 'packaging',
      title: 'Foil-lined meal boxes (30 pcs) & poly carry bags',
      amount: 210,
      notes: 'Bulk stock allocation',
      createdBy: 'Farhan Manager',
      createdAt: makeIsoOffset(-300),
    },
    {
      id: 'exp-3',
      date: today,
      category: 'gas',
      title: 'LP Gas & cooking oil daily allocation',
      amount: 180,
      createdBy: 'Muntasir Owner',
      createdAt: makeIsoOffset(-290),
    },
  ];

  const notifications: AdminNotification[] = [
    {
      id: 'notif-1',
      type: 'high_risk_order',
      title: 'High-Risk Phone Order (#N-01) — Amount Mismatch',
      message:
        'Rafiul Karim (01688990011, 3 prior ghosted) sent ৳150 Nagad TrxID NGD1109W77 against ৳175 full advance required.',
      priority: 'critical',
      read: false,
      targetTab: 'orders',
      targetId: 'ord-ku-1006',
      createdAt: makeIsoOffset(-9),
    },
    {
      id: 'notif-2',
      type: 'new_order',
      title: 'New MFS Order Pending Verification (#G-01)',
      message:
        'Mahfuzur Islam placed Beef Bhuna + Plain Polao — bKash ৳50 TrxID BKS2K91Z04.',
      priority: 'high',
      read: false,
      targetTab: 'orders',
      targetId: 'ord-ku-1005',
      createdAt: makeIsoOffset(-2),
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud-1',
      actorName: 'Farhan Manager',
      actorRole: 'manager',
      action: 'APPROVE_ORDER',
      targetType: 'order',
      targetId: '#H-01',
      details: 'Verified Nagad TrxID NGD7720KLP (৳200) and approved order.',
      createdAt: makeIsoOffset(-64),
    },
    {
      id: 'aud-2',
      actorName: 'Muntasir Owner',
      actorRole: 'owner',
      action: 'ASSIGN_RIDER_BAG',
      targetType: 'rider',
      targetId: 'rider-1',
      details: 'Assigned Zones H & I deliveries (#H-01, #H-02, #I-02, #I-03) to Rakib Hasan.',
      createdAt: makeIsoOffset(-30),
    },
  ];

  const historicalMetrics: HistoricalDayMetric[] = [
    { date: getTodayDateStr(13), label: getShortDayLabel(13), revenue: 4820, cost: 3180, profit: 1640, plates: 22 },
    { date: getTodayDateStr(12), label: getShortDayLabel(12), revenue: 5490, cost: 3520, profit: 1970, plates: 25 },
    { date: getTodayDateStr(11), label: getShortDayLabel(11), revenue: 5120, cost: 3410, profit: 1710, plates: 23 },
    { date: getTodayDateStr(10), label: getShortDayLabel(10), revenue: 6340, cost: 4050, profit: 2290, plates: 29 },
    { date: getTodayDateStr(9), label: getShortDayLabel(9), revenue: 5890, cost: 3780, profit: 2110, plates: 27 },
    { date: getTodayDateStr(8), label: getShortDayLabel(8), revenue: 7150, cost: 4480, profit: 2670, plates: 33 },
    { date: getTodayDateStr(7), label: getShortDayLabel(7), revenue: 6780, cost: 4310, profit: 2470, plates: 31 },
    { date: getTodayDateStr(6), label: getShortDayLabel(6), revenue: 6120, cost: 3920, profit: 2200, plates: 28 },
    { date: getTodayDateStr(5), label: getShortDayLabel(5), revenue: 6940, cost: 4390, profit: 2550, plates: 32 },
    { date: getTodayDateStr(4), label: getShortDayLabel(4), revenue: 7420, cost: 4610, profit: 2810, plates: 34 },
    { date: getTodayDateStr(3), label: getShortDayLabel(3), revenue: 6890, cost: 4350, profit: 2540, plates: 31 },
    { date: getTodayDateStr(2), label: getShortDayLabel(2), revenue: 7850, cost: 4890, profit: 2960, plates: 36 },
    { date: getTodayDateStr(1), label: getShortDayLabel(1), revenue: 8210, cost: 5040, profit: 3170, plates: 38 },
  ];

  const riderSettlements: RiderSettlementRecord[] = [
    {
      id: 'settle-seed-1',
      riderId: 'rider-1',
      riderName: 'Rakib Hasan',
      date: getTodayDateStr(1),
      deliveredCount: 14,
      codCollected: 2890,
      riderEarnings: 360,
      netCashHandedOver: 2530,
      paymentMethod: 'cash',
      paymentTrxId: 'CASH-HANDOVER-01',
      paymentNote: 'Yesterday lunch & dinner cash settled at kitchen counter',
      settledBy: 'Muntasir Owner',
      settledAt: makeIsoOffset(-1380),
    },
  ];

  const riderActivityLogs: RiderActivityLog[] = [
    {
      id: 'ract-seed-1',
      riderId: 'rider-1',
      riderName: 'Rakib Hasan',
      action: 'delivered',
      orderId: 'ord-ku-1001',
      boxToken: '#I-01',
      customerName: 'Tanvir Ahmed',
      customerPhone: '01712345678',
      zoneName: 'Islam Nagar Mess Road',
      messAddress: 'Bismillah Student Mess, Lane 3, Islam Nagar',
      codCollected: 175,
      earningsImpact: 20,
      createdAt: makeIsoOffset(-22),
    },
    {
      id: 'ract-seed-2',
      riderId: 'rider-1',
      riderName: 'Rakib Hasan',
      action: 'out_for_delivery',
      orderId: 'ord-ku-1002',
      boxToken: '#H-01',
      customerName: 'Nafisa Rahman',
      customerPhone: '01815223344',
      zoneName: 'KU Residential Halls',
      messAddress: 'Bangamata Begum Fazilatunnesa Mujib Hall',
      createdAt: makeIsoOffset(-35),
    },
    {
      id: 'ract-seed-3',
      riderId: 'rider-2',
      riderName: 'Sajjad Mia',
      action: 'out_for_delivery',
      orderId: 'ord-ku-1009',
      boxToken: '#G-02',
      customerName: 'Sadia Afrin',
      customerPhone: '01955443322',
      zoneName: 'Gollamari & Moyur Bridge',
      messAddress: 'Moyur View Apartment, Gollamari',
      createdAt: makeIsoOffset(-25),
    },
    {
      id: 'ract-seed-4',
      riderId: 'rider-1',
      riderName: 'Rakib Hasan',
      action: 'settled',
      note: 'Yesterday lunch & dinner cash settled at kitchen counter',
      codCollected: 2890,
      earningsImpact: 360,
      paymentMethod: 'cash',
      paymentTrxId: 'CASH-HANDOVER-01',
      createdAt: makeIsoOffset(-1380),
    },
  ];

  const riderPhoneMap = new Map(riders.map((r) => [r.id, r.phone]));
  const normalizedSeedOrders = orders.map((o) => ({
    ...o,
    assignedRiderPhone: o.assignedRiderId ? riderPhoneMap.get(o.assignedRiderId) : undefined,
    packedItemIndices:
      ['packed', 'out_for_delivery', 'delivered'].includes(o.orderStatus)
        ? o.items.map((_, idx) => idx)
        : [],
  }));

  return {
    brand,
    zones,
    slots,
    categories,
    menuItems,
    kitchenFormulas,
    orders: normalizedSeedOrders,
    customers,
    riders,
    riderSettlements,
    riderActivityLogs,
    staffUsers,
    expenses,
    notifications,
    auditLogs,
    historicalMetrics,
    usedTrxIds,
    promoCodes: [],
    processedClientActions: [],
    schemaVersion: CURRENT_SCHEMA_VERSION,
    version: 1,
  };
}

function normalizeCategory(raw: string): MenuCategory {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  if (!cleaned) return 'chicken';
  if (cleaned === 'egg_veg') return 'egg_side';
  return cleaned;
}

function migrateStoreState(state: StoreState): StoreState {
  if (!state.brand.hero) {
    state.brand.hero = createDefaultHero();
  }

  const slotIds = state.slots.map((s) => s.id);
  const prevVersion = state.schemaVersion ?? 1;

  if (prevVersion < 2) {
    // Refresh robotic Round-1 default hero copy to polished restaurant copy
    if (
      state.brand.hero.headlineBn.includes('০.৫ স্টেপ') ||
      state.brand.hero.subheadline.includes('half-step')
    ) {
      state.brand.hero = createDefaultHero();
    }
    if (state.brand.announcement.includes('কোনো ডেলিভারি চার্জ নেই')) {
      state.brand.announcement = 'দুপুরের খাবারের অর্ডার চলছে — ৩+ বক্স অর্ডারে ডেলিভারি সম্পূর্ণ ফ্রি';
    }

    // Upgrade to standalone à-la-carte catalog while preserving any custom admin dishes
    const standaloneDefaults = createDefaultStandaloneMenu(
      slotIds.length > 0 ? slotIds : ['slot-lunch', 'slot-dinner']
    );
    const defaultIds = new Set(standaloneDefaults.map((d) => d.id));
    const customItems = state.menuItems
      .filter((m) => !defaultIds.has(m.id) && m.id !== 'item-egg-bhorta')
      .map((m) => ({
        ...m,
        category: normalizeCategory(String(m.category)),
        allowHalfStep: typeof m.allowHalfStep === 'boolean' ? m.allowHalfStep : true,
        riceModifiers: [],
        addOns: [],
      }));

    state.menuItems = [...standaloneDefaults, ...customItems];

    const seededDeliveryNotes: Record<string, string> = {
      'ord-ku-1001': 'মসজিদ গলির শেষ বাড়ির লাল গেটে কল দেবেন',
      'ord-ku-1002': 'হলের মেইন গেটে গার্ড মামার কাছে রেখে কল দিলেই নামব',
      'ord-ku-1003': 'পুকুর পাড়ের সাইড গেটে এসে মিসকল দেবেন',
      'ord-ku-1004': 'নিচতলার চায়ের দোকানের পাশে এসে কল দিন, নিজে নেমে নেব',
      'ord-ku-1005': 'ফার্মেসির পাশের সিঁড়ি দিয়ে ২য় তলায় এসে বেল দেবেন',
      'ord-ku-1007': 'ইসলাম নগর কাঁচাবাজার মোড় পার হয়ে ডানপাশের ২য় বিল্ডিং',
      'ord-ku-1009': 'লিফটে ৩ তলায় এসে কল দেবেন',
    };

    state.orders = state.orders.map((ord) => {
      if (ord.id === 'ord-ku-1007' && ord.orderStatus === 'approved' && !ord.assignedRiderId) {
        return {
          ...ord,
          orderStatus: 'out_for_delivery',
          assignedRiderId: 'rider-1',
          assignedRiderName: 'Rakib Hasan',
          deliveryNote: ord.deliveryNote || seededDeliveryNotes[ord.id] || '',
        };
      }
      return {
        ...ord,
        deliveryNote: ord.deliveryNote || seededDeliveryNotes[ord.id] || '',
      };
    });
  }

  // Round-3 (v3) non-destructive defaults
  if (!Array.isArray(state.categories) || state.categories.length === 0) {
    state.categories = createDefaultCategories();
  }
  if (!state.kitchenFormulas || typeof state.kitchenFormulas !== 'object') {
    state.kitchenFormulas = createDefaultKitchenFormulas();
  } else {
    if (typeof state.kitchenFormulas.bufferPercent !== 'number') {
      state.kitchenFormulas.bufferPercent = 5;
    }
    if (!state.kitchenFormulas.byDish || typeof state.kitchenFormulas.byDish !== 'object') {
      state.kitchenFormulas.byDish = createDefaultKitchenFormulas().byDish;
    }
  }
  if (!Array.isArray(state.riderSettlements)) {
    state.riderSettlements = [
      {
        id: 'settle-seed-1',
        riderId: 'rider-1',
        riderName: 'Rakib Hasan',
        date: getTodayDateStr(1),
        deliveredCount: 14,
        codCollected: 2890,
        riderEarnings: 360,
        netCashHandedOver: 2530,
        paymentMethod: 'cash',
        paymentTrxId: 'CASH-HANDOVER-01',
        paymentNote: 'Yesterday shift settled in cash',
        settledBy: 'Muntasir Owner',
        settledAt: makeIsoOffset(-1380),
      },
    ];
  } else {
    state.riderSettlements = state.riderSettlements.map((s) => ({
      ...s,
      paymentMethod: s.paymentMethod || 'cash',
    }));
  }

  if (!Array.isArray(state.riderActivityLogs)) {
    state.riderActivityLogs = [];
    // Backfill basic activity records from existing rider-assigned orders
    for (const o of state.orders) {
      if (o.assignedRiderId && o.assignedRiderName) {
        const rider = state.riders.find((r) => r.id === o.assignedRiderId);
        const action =
          o.orderStatus === 'delivered'
            ? 'delivered'
            : o.orderStatus === 'returned'
              ? 'returned'
              : o.orderStatus === 'unreachable'
                ? 'unreachable'
                : o.orderStatus === 'cancelled'
                  ? 'cancelled'
                  : 'out_for_delivery';
        state.riderActivityLogs.push({
          id: `ract-mig-${o.id}`,
          riderId: o.assignedRiderId,
          riderName: o.assignedRiderName,
          action,
          orderId: o.id,
          boxToken: o.boxToken,
          customerName: o.customerName,
          customerPhone: o.customerPhone,
          zoneName: o.zoneName,
          messAddress: o.messAddress,
          reason: o.returnReason,
          note: o.returnNote,
          codCollected: o.orderStatus === 'delivered' ? (o.cashCollectedByRider ?? o.codDue) : undefined,
          earningsImpact: o.orderStatus === 'delivered' ? (rider?.commissionPerDelivery ?? 20) : undefined,
          createdAt: o.deliveredAt || o.returnedAt || o.packedAt || o.placedAt,
        });
      }
    }
  }

  // Ensure seeded riders have a default liveLocation object for live tracking compatibility
  state.riders = state.riders.map((r) => ({
    ...r,
    liveLocation:
      r.liveLocation ||
      (r.id === 'rider-1'
        ? {
            lat: 22.8028,
            lng: 89.5352,
            accuracy: 18,
            updatedAt: new Date().toISOString(),
            sharing: true,
          }
        : undefined),
  }));

  const riderPhoneById = new Map(state.riders.map((r) => [r.id, r.phone]));

  const defaultHero = createDefaultHero();
  if (!state.brand.hero.eyebrowBn) state.brand.hero.eyebrowBn = defaultHero.eyebrowBn;
  if (!state.brand.hero.subheadlineBn) state.brand.hero.subheadlineBn = defaultHero.subheadlineBn;
  if (!state.brand.hero.ctaLabelBn) state.brand.hero.ctaLabelBn = defaultHero.ctaLabelBn;
  if (!state.brand.hero.highlightNoteBn) state.brand.hero.highlightNoteBn = defaultHero.highlightNoteBn;
  if (!state.brand.announcementEn) {
    state.brand.announcementEn = 'Lunch pre-orders are open — Free delivery on 3+ meal packs';
  }
  if (!state.brand.story) {
    state.brand.story = createDefaultStory();
  }

  state.slots = state.slots.map((slot) => ({
    ...slot,
    deliveryStartTime:
      slot.deliveryStartTime || (slot.mealType === 'dinner' ? '20:15' : '13:15'),
    deliveryEndTime:
      slot.deliveryEndTime || (slot.mealType === 'dinner' ? '21:30' : '14:15'),
    closedByCutoff: Boolean(slot.closedByCutoff),
  }));

  // Ensure CRM profiles keep typed delivery note from latest order if present
  for (const phone of Object.keys(state.customers || {})) {
    const cust = state.customers[phone];
    if (!cust.savedDeliveryNote) {
      const latestWithNote = state.orders.find(
        (o) => o.customerPhone === phone && o.deliveryNote && o.deliveryNote.trim()
      );
      if (latestWithNote) {
        cust.savedDeliveryNote = latestWithNote.deliveryNote;
      }
    }
  }

  state.orders = state.orders.map((order) => ({
    ...order,
    assignedRiderPhone:
      order.assignedRiderPhone ||
      (order.assignedRiderId ? riderPhoneById.get(order.assignedRiderId) : undefined),
    packedItemIndices: Array.isArray(order.packedItemIndices)
      ? order.packedItemIndices
      : ['packed', 'out_for_delivery', 'delivered'].includes(order.orderStatus)
        ? order.items.map((_, idx) => idx)
        : [],
  }));

  if (prevVersion < CURRENT_SCHEMA_VERSION) {
    state.schemaVersion = CURRENT_SCHEMA_VERSION;
    saveToDisk(state);
  }

  state.menuItems = state.menuItems.map((item) => {
    const allowHalfStep =
      typeof item.allowHalfStep === 'boolean' ? item.allowHalfStep : item.step === 0.5;
    const unitType: MenuUnitType = item.unitType || 'piece';
    const derivedBase =
      typeof item.baseUnitPrice === 'number' && item.baseUnitPrice > 0
        ? item.baseUnitPrice
        : item.variants?.find((v) => v.pieces === 1)?.price || 100;
    const minQuantity = allowHalfStep ? Math.max(0.5, item.minQuantity || 0.5) : Math.max(1, Math.round(item.minQuantity || 1));
    const maxQuantity = Math.max(minQuantity, item.maxQuantity || 10);
    const recommendedAmounts =
      Array.isArray(item.recommendedAmounts) && item.recommendedAmounts.length > 0
        ? Array.from(
            new Set(
              item.recommendedAmounts.map((n) =>
                normalizeStepQuantity(Number(n) || 1, allowHalfStep, minQuantity, maxQuantity)
              )
            )
          ).sort((a, b) => a - b)
        : allowHalfStep
          ? [0.5, 1, 1.5, 2]
          : [1, 2, 3];

    return {
      ...item,
      category: normalizeCategory(String(item.category)),
      unitType,
      baseUnitPrice: derivedBase,
      allowHalfStep,
      step: allowHalfStep ? 0.5 : 1,
      minQuantity,
      maxQuantity,
      recommendedAmounts,
      variants: buildVariantsFromBase(derivedBase, unitType, recommendedAmounts, allowHalfStep),
    };
  });

  state.orders = state.orders.map((order) => ({
    ...order,
    deliveryNote: typeof order.deliveryNote === 'string' ? order.deliveryNote : '',
    items: order.items.map((it) => ({
      ...it,
      category: normalizeCategory(String(it.category)),
      unitType: it.unitType || 'piece',
      baseUnitPrice: it.baseUnitPrice || Math.round(it.unitPrice / Math.max(0.5, it.pieces)),
    })),
  }));

  if (!Array.isArray(state.promoCodes)) {
    state.promoCodes = [];
  }

  return state;
}

const DHAKA_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Dhaka',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getDhakaDateStr(date: Date | number = Date.now()): string {
  const d = typeof date === 'number' ? new Date(date) : date;
  return DHAKA_DATE_FMT.format(d);
}

export function dhakaDateAndTimeToIso(dateStr: string, hhmm: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const iso = `${dateStr}T${hhmm}:00+06:00`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function evaluatePromoCode(
  store: StoreState,
  rawCode: string | undefined,
  subtotal: number,
  phone: string
):
  | { ok: true; promo: PromoCode; discountAmount: number }
  | { ok: false; error: string } {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) {
    return { ok: false, error: 'Please enter a promo code.' };
  }
  const list = Array.isArray(store.promoCodes) ? store.promoCodes : [];
  const promo = list.find((p) => p.code.toUpperCase() === code && p.active);
  if (!promo) {
    return { ok: false, error: `Promo code "${code}" is invalid or inactive.` };
  }
  if (promo.expiresAt) {
    const expMs = new Date(promo.expiresAt).getTime();
    if (Number.isFinite(expMs) && expMs < Date.now()) {
      return { ok: false, error: `Promo code "${code}" has expired.` };
    }
  }
  if (promo.usageLimit && promo.usageLimit > 0 && promo.usedCount >= promo.usageLimit) {
    return { ok: false, error: `Promo code "${code}" has reached its usage limit.` };
  }
  if (subtotal < (promo.minOrderAmount || 0)) {
    return {
      ok: false,
      error: `Minimum order subtotal for "${code}" is ৳${promo.minOrderAmount}.`,
    };
  }
  if (promo.firstOrderOnly && phone) {
    const profile = store.customers[phone];
    const hasPriorOrder =
      (profile && profile.deliveredCount > 0) ||
      store.orders.some(
        (o) =>
          o.customerPhone === phone &&
          o.orderStatus !== 'cancelled' &&
          o.orderStatus !== 'rejected'
      );
    if (hasPriorOrder) {
      return { ok: false, error: `Promo code "${code}" is valid for first-time orders only.` };
    }
  }

  let discountAmount = 0;
  if (promo.discountType === 'percent') {
    discountAmount = Math.round((subtotal * promo.discountValue) / 100);
    if (promo.maxDiscount && promo.maxDiscount > 0) {
      discountAmount = Math.min(discountAmount, promo.maxDiscount);
    }
  } else {
    discountAmount = Math.round(promo.discountValue);
  }
  discountAmount = Math.max(0, Math.min(subtotal, discountAmount));
  if (discountAmount <= 0) {
    return { ok: false, error: `Promo code "${code}" gives no discount on this order.` };
  }

  return { ok: true, promo, discountAmount };
}

/**
 * Reconciles every slot's bookedPlates against actual non-cancelled, non-rejected orders
 * (since dailyResetAt if the slot auto-resets daily) so capacity counters never drift out of sync.
 */
export function reconcileSlotCapacities(store: StoreState): boolean {
  let changed = false;
  const resetCutoffBySlot = new Map<string, number>();
  for (const slot of store.slots) {
    if (slot.dailyResetAt) {
      const ms = new Date(slot.dailyResetAt).getTime();
      if (Number.isFinite(ms)) resetCutoffBySlot.set(slot.id, ms);
    }
  }

  const activeBoxesBySlot = new Map<string, number>();
  for (const order of store.orders) {
    if (order.orderStatus === 'cancelled' || order.orderStatus === 'rejected') continue;
    const resetMs = resetCutoffBySlot.get(order.slotId);
    if (resetMs !== undefined) {
      const placedMs = new Date(order.placedAt).getTime();
      if (Number.isFinite(placedMs) && placedMs < resetMs) continue;
    }
    const prev = activeBoxesBySlot.get(order.slotId) || 0;
    activeBoxesBySlot.set(
      order.slotId,
      prev + Math.max(0, Math.floor(Number(order.totalBoxes) || 0))
    );
  }
  for (const slot of store.slots) {
    const expected = activeBoxesBySlot.get(slot.id) || 0;
    if (slot.bookedPlates !== expected) {
      slot.bookedPlates = expected;
      changed = true;
    }
  }
  return changed;
}

/**
 * Automatically locks any open slot whose cutoff time has passed.
 * Per owner requirement: once expired, the slot stays closed until an Admin
 * explicitly re-opens it with a new future cutoff time.
 */
export function syncExpiredSlots(store: StoreState): boolean {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const todayDhaka = getDhakaDateStr(nowMs);
  let changed = false;

  for (const slot of store.slots) {
    // Daily auto-reset: open today's batch automatically on a new Asia/Dhaka day if scheduled cutoff is still ahead
    if (
      slot.autoResetDaily &&
      slot.dailyCutoffTime &&
      slot.lastAutoResetDate !== todayDhaka
    ) {
      const todayCutoffIso = dhakaDateAndTimeToIso(todayDhaka, slot.dailyCutoffTime);
      if (todayCutoffIso && new Date(todayCutoffIso).getTime() > nowMs) {
        slot.cutoffIso = todayCutoffIso;
        slot.status = 'open';
        slot.closedByCutoff = false;
        slot.cutoffExpiredAt = undefined;
        slot.lastAutoResetDate = todayDhaka;
        slot.dailyResetAt = nowIso;
        slot.bookedPlates = 0;
        slot.zoneCounters = {};
        changed = true;
        pushNotification(store, {
          type: 'slot_capacity_alert',
          title: `${slot.title} Auto-Opened for Today`,
          message: `Daily schedule reset capacity to ${slot.maxCapacity} boxes (cutoff ${slot.dailyCutoffTime} BST).`,
          priority: 'normal',
          targetTab: 'slots',
          targetId: slot.id,
        });
        continue;
      }
    }

    if (slot.status === 'open') {
      const cutoffMs = new Date(slot.cutoffIso).getTime();
      if (Number.isFinite(cutoffMs) && cutoffMs <= nowMs) {
        slot.status = 'closed';
        slot.closedByCutoff = true;
        slot.cutoffExpiredAt = nowIso;
        changed = true;
        pushNotification(store, {
          type: 'slot_capacity_alert',
          title: `${slot.title} Cutoff Passed — Closed`,
          message: `Ordering closed automatically at cutoff. Re-open manually with a fresh cutoff time when ready.`,
          priority: 'high',
          targetTab: 'slots',
          targetId: slot.id,
        });
      }
    }
  }

  if (changed) {
    store.version += 1;
    saveToDisk(store);
    broadcastRealtime('slot_cutoff_expired', store.version);
  }
  return changed;
}

export function replaceStoreState(nextState: StoreState): StoreState {
  if (fs.existsSync(DATA_FILE)) {
    try {
      const safetyPath = path.join(DATA_DIR, 'store.pre-restore.json');
      fs.copyFileSync(DATA_FILE, safetyPath);
    } catch {
      // Non-fatal if safety copy fails
    }
  }
  const migrated = migrateStoreState(nextState);
  reconcileSlotCapacities(migrated);
  migrated.version = (globalThis._ghoroaStore?.version || migrated.version || 1) + 1;
  globalThis._ghoroaStore = migrated;
  saveToDisk(migrated);
  broadcastRealtime('store_restored', migrated.version);
  return migrated;
}

function loadFromDisk(): StoreState | null {
  try {
    if (!fs.existsSync(DATA_FILE)) return null;
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as StoreState;
    if (!parsed || !parsed.brand || !Array.isArray(parsed.slots)) return null;
    const migrated = migrateStoreState(parsed);
    if (reconcileSlotCapacities(migrated)) {
      saveToDisk(migrated);
    }
    return migrated;
  } catch {
    return null;
  }
}

function saveToDisk(state: StoreState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${DATA_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state), 'utf8');
    fs.renameSync(tmp, DATA_FILE);
  } catch {
    // Graceful memory fallback if filesystem is read-only (e.g. Vercel).
    // Durable persistence in that environment is Supabase (see below).
  }
  scheduleSupabasePersist(state);
}

/**
 * Queue a fire-and-forget snapshot upsert to Supabase. Snapshots are deep
 * cloned at schedule time and chained so writes land in order. Only runs
 * after `ensureStoreLoaded()` has marked the in-memory store ready, so a
 * provisional local-file fallback can never overwrite the remote snapshot
 * before the first remote load has happened.
 */
function scheduleSupabasePersist(state: StoreState): void {
  if (!isSupabaseConfigured() || !globalThis._ghoroaStoreReady) return;
  // If Supabase was unreachable at load time this instance is running on a
  // local seed — never overwrite the (possibly healthy) remote snapshot
  // with it. The next cold start retries the remote load.
  if (globalThis._ghoroaRemoteVerified === false) return;
  let snapshot: StoreState;
  try {
    snapshot = JSON.parse(JSON.stringify(state)) as StoreState;
  } catch {
    return;
  }
  const previous = globalThis._ghoroaPersistPromise ?? Promise.resolve();
  globalThis._ghoroaPersistPromise = previous
    .then(() => upsertStoreToSupabase(snapshot))
    .then((ok) => {
      if (!ok) {
        console.error('[supabase] store snapshot was not persisted to Supabase');
      }
    })
    .catch((error) => {
      console.error('[supabase] store snapshot persist failed:', error);
    });
}

/** Await any queued Supabase snapshot writes. Callers that mutate must await
 *  this (directly or via `persistStore`) before responding on Vercel, where
 *  the function may freeze as soon as the response is sent. */
export async function flushStorePersistence(): Promise<void> {
  let pending = globalThis._ghoroaPersistPromise;
  while (pending) {
    try {
      await pending;
    } catch {
      // Errors are already logged by the persist chain.
    }
    if (globalThis._ghoroaPersistPromise === pending) break;
    pending = globalThis._ghoroaPersistPromise;
  }
}

/**
 * Load the durable store exactly once per server instance.
 *
 * - Supabase configured + remote row exists -> use it (production/Vercel).
 * - Supabase configured + no row yet -> migrate the committed local seed
 *   file (or a fresh seed) up to Supabase and await that first write.
 * - Supabase not configured -> local `.ghoroa-data/store.json` (dev).
 *
 * Every route handler / server page must `await ensureStoreLoaded()` before
 * calling the synchronous `getStore()`. Concurrent callers share one load.
 */
export async function ensureStoreLoaded(): Promise<StoreState> {
  if (globalThis._ghoroaStoreReady && globalThis._ghoroaStore) {
    return getStore();
  }
  if (!globalThis._ghoroaStoreInitPromise) {
    globalThis._ghoroaStoreInitPromise = (async () => {
      try {
        if (isSupabaseConfigured()) {
          try {
            const remote = await fetchStoreFromSupabase();
            // Fetch succeeded (row present or database confirmed empty):
            // writes are safe to send back to Supabase from this instance.
            globalThis._ghoroaRemoteVerified = true;
            if (remote) {
              const migrated = migrateStoreState(remote);
              globalThis._ghoroaStore = migrated;
              globalThis._ghoroaStoreReady = true;
              if (reconcileSlotCapacities(migrated)) {
                saveToDisk(migrated);
              }
              return;
            }
          } catch (fetchError) {
            globalThis._ghoroaRemoteVerified = false;
            console.error(
              '[store] Supabase unreachable at load; using local seed for this instance only:',
              fetchError
            );
          }
        }
        // No remote snapshot (or local dev): keep any already-provisioned
        // in-memory state, otherwise load the seed file / create a seed.
        if (!globalThis._ghoroaStore) {
          const diskState = loadFromDisk();
          globalThis._ghoroaStore = diskState ?? createSeedState();
        } else if ((globalThis._ghoroaStore.schemaVersion ?? 1) < CURRENT_SCHEMA_VERSION) {
          globalThis._ghoroaStore = migrateStoreState(globalThis._ghoroaStore);
        }
        globalThis._ghoroaStoreReady = true;
        // First run against a fresh Supabase project: persist the seed
        // snapshot now (awaited below) so production is durable from the
        // very first request instead of resetting on the next cold start.
        if (isSupabaseConfigured()) {
          saveToDisk(globalThis._ghoroaStore);
        }
      } catch (error) {
        console.error('[store] ensureStoreLoaded failed, falling back to seed:', error);
        if (!globalThis._ghoroaStore) {
          globalThis._ghoroaStore = createSeedState();
        }
        globalThis._ghoroaStoreReady = true;
      }
    })();
  }
  await globalThis._ghoroaStoreInitPromise;
  const store = getStore();
  // Flush side-effects of the load itself (slot reconcile/expiry), so a
  // read-only GET on Vercel still lands its writes in Supabase.
  await flushStorePersistence();
  return store;
}

export async function checkStoreHealth(): Promise<{
  mode: 'supabase' | 'local';
  reachable: boolean;
  version?: number;
  error?: string;
}> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      return { mode: 'supabase', reachable: false, error: 'Supabase client unavailable.' };
    }
    try {
      const { data, error } = await supabase
        .from(STORE_TABLE)
        .select('version')
        .eq('id', STORE_ROW_ID)
        .maybeSingle();
      if (error) {
        return { mode: 'supabase', reachable: false, error: error.message };
      }
      return {
        mode: 'supabase',
        reachable: true,
        version: typeof data?.version === 'number' ? data.version : undefined,
      };
    } catch (err) {
      return {
        mode: 'supabase',
        reachable: false,
        error: err instanceof Error ? err.message : 'Unable to reach Supabase.',
      };
    }
  }

  try {
    const store = getStore();
    return {
      mode: 'local',
      reachable: true,
      version: store.version,
    };
  } catch (err) {
    return {
      mode: 'local',
      reachable: false,
      error: err instanceof Error ? err.message : 'Local store error.',
    };
  }
}

export function getStore(): StoreState {
  if (!globalThis._ghoroaStore) {
    const diskState = loadFromDisk();
    if (diskState) {
      globalThis._ghoroaStore = diskState;
    } else {
      const seed = createSeedState();
      globalThis._ghoroaStore = seed;
      saveToDisk(seed);
    }
  } else if ((globalThis._ghoroaStore.schemaVersion ?? 1) < CURRENT_SCHEMA_VERSION) {
    globalThis._ghoroaStore = migrateStoreState(globalThis._ghoroaStore);
  }
  if (reconcileSlotCapacities(globalThis._ghoroaStore)) {
    saveToDisk(globalThis._ghoroaStore);
  }
  syncExpiredSlots(globalThis._ghoroaStore);
  return globalThis._ghoroaStore;
}

export async function persistStore(eventType: string): Promise<StoreState> {
  const store = getStore();
  store.version += 1;
  saveToDisk(store);
  broadcastRealtime(eventType, store.version);
  // Await the Supabase snapshot before the caller responds: on Vercel the
  // serverless function may freeze right after the response is sent.
  await flushStorePersistence();
  return store;
}

export function pushNotification(
  store: StoreState,
  input: Omit<AdminNotification, 'id' | 'read' | 'createdAt'>
): AdminNotification {
  const item: AdminNotification = {
    ...input,
    id: `notif-${crypto.randomBytes(4).toString('hex')}`,
    read: false,
    createdAt: new Date().toISOString(),
  };
  store.notifications.unshift(item);
  if (store.notifications.length > 80) {
    store.notifications = store.notifications.slice(0, 80);
  }
  return item;
}

export function pushAuditLog(
  store: StoreState,
  input: {
    actorName: string;
    actorRole: StaffRole;
    action: string;
    targetType: AuditLogEntry['targetType'];
    targetId: string;
    details: string;
  }
): AuditLogEntry {
  const entry: AuditLogEntry = {
    ...input,
    id: `aud-${crypto.randomBytes(4).toString('hex')}`,
    createdAt: new Date().toISOString(),
  };
  store.auditLogs.unshift(entry);
  if (store.auditLogs.length > 250) {
    store.auditLogs = store.auditLogs.slice(0, 250);
  }
  return entry;
}

export function pushRiderActivity(
  store: StoreState,
  input: Omit<RiderActivityLog, 'id' | 'createdAt'>
): RiderActivityLog {
  if (!Array.isArray(store.riderActivityLogs)) {
    store.riderActivityLogs = [];
  }
  const entry: RiderActivityLog = {
    ...input,
    id: `ract-${crypto.randomBytes(4).toString('hex')}`,
    createdAt: new Date().toISOString(),
  };
  store.riderActivityLogs.unshift(entry);
  if (store.riderActivityLogs.length > 1000) {
    store.riderActivityLogs = store.riderActivityLogs.slice(0, 1000);
  }
  return entry;
}

export interface CartSelectionInput {
  menuItemId: string;
  pieces: number | string;
  riceModifierId?: string;
  addOnIds?: string[];
  quantity: number | string;
}

export function computeOrderPricingServer(
  store: StoreState,
  slotId: string,
  zoneCode: string,
  phone: string,
  selections: CartSelectionInput[],
  promoCodeRaw?: string
):
  | {
      ok: true;
      slot: MealSlot;
      zone: DeliveryZone;
      items: OrderLineItem[];
      totalBoxes: number;
      subtotal: number;
      discountAmount: number;
      promoCode?: string;
      promoId?: string;
      packagingFee: number;
      deliveryFee: number;
      freeDeliveryApplied: boolean;
      totalAmount: number;
      advanceRequired: number;
      advanceReason: string;
      forceFullAdvance: boolean;
    }
  | { ok: false; error: string; status: number } {
  syncExpiredSlots(store);
  const slot = store.slots.find((s) => s.id === slotId);
  if (!slot) return { ok: false, error: 'Selected meal slot was not found.', status: 404 };
  if (slot.status !== 'open') {
    return {
      ok: false,
      error: slot.closedByCutoff
        ? 'Ordering closed because the cutoff time passed. Please wait until the next batch opens.'
        : 'This meal slot is currently paused or closed.',
      status: 400,
    };
  }
  if (new Date(slot.cutoffIso).getTime() <= Date.now()) {
    syncExpiredSlots(store);
    return {
      ok: false,
      error: 'Ordering cutoff time for this meal slot has passed.',
      status: 400,
    };
  }

  const zone = store.zones.find((z) => z.code === zoneCode && z.active);
  if (!zone) {
    return { ok: false, error: 'Please select a valid active delivery area.', status: 400 };
  }

  if (!Array.isArray(selections) || selections.length === 0) {
    return { ok: false, error: 'Your order bag is empty.', status: 400 };
  }

  const items: OrderLineItem[] = [];
  let mainBoxes = 0;
  let totalItemCount = 0;
  let subtotal = 0;
  let packagingFee = 0;
  let itemMandatoryAdvance = 0;

  for (const sel of selections) {
    const qtyParsed = parseQuantityForStep(sel.quantity, false, 1, 15, true);
    if (qtyParsed === null) {
      return {
        ok: false,
        error: 'Quantity per item must be a whole number between 1 and 15.',
        status: 400,
      };
    }
    const qty = qtyParsed;

    const menu = store.menuItems.find(
      (m) => m.id === sel.menuItemId && m.active && m.slotIds.includes(slot.id)
    );
    if (!menu) {
      return {
        ok: false,
        error: 'One of the selected dishes is unavailable for this meal slot.',
        status: 400,
      };
    }

    const allowHalfStep = Boolean(menu.allowHalfStep);
    const minQty = allowHalfStep
      ? Math.max(0.5, menu.minQuantity || 0.5)
      : Math.max(1, Math.ceil(menu.minQuantity || 1));
    const maxQty = Math.max(minQty, menu.maxQuantity || 10);

    const parsedPieces = parseQuantityForStep(sel.pieces, allowHalfStep, minQty, maxQty, true);
    if (parsedPieces === null) {
      return {
        ok: false,
        error: allowHalfStep
          ? `Portion for ${menu.nameEn} must be a 0.5-step quantity between ${minQty} and ${maxQty}.`
          : `${menu.nameEn} must be ordered in whole units (${minQty} to ${maxQty}).`,
        status: 400,
      };
    }

    const rice =
      sel.riceModifierId && menu.riceModifiers.length > 0
        ? menu.riceModifiers.find((r) => r.id === sel.riceModifierId && r.enabled) || null
        : null;

    const addOnIdSet = new Set(Array.isArray(sel.addOnIds) ? sel.addOnIds : []);
    const chosenAddOns =
      menu.addOns.length > 0
        ? menu.addOns.filter((a) => a.enabled && addOnIdSet.has(a.id))
        : [];
    const addOnsPrice = chosenAddOns.reduce((acc, a) => acc + a.price, 0);

    const basePortionPrice = calculateLinearUnitPrice(menu.baseUnitPrice, parsedPieces);
    const unitPrice = Math.max(0, basePortionPrice + (rice?.priceDelta ?? 0) + addOnsPrice);
    const lineTotal = unitPrice * qty;
    const labels = formatUnitLabel(parsedPieces, menu.unitType);

    totalItemCount += qty;
    if (menu.category !== 'dal_bhorta' && menu.category !== 'egg_side') {
      mainBoxes += qty;
    }

    subtotal += lineTotal;
    packagingFee += menu.packagingFee * qty;
    if (menu.mandatoryAdvance) {
      itemMandatoryAdvance = Math.max(itemMandatoryAdvance, menu.mandatoryAdvanceAmount || 50);
    }

    items.push({
      menuItemId: menu.id,
      menuItemNameEn: menu.nameEn,
      menuItemNameBn: menu.nameBn,
      category: menu.category,
      unitType: menu.unitType,
      baseUnitPrice: menu.baseUnitPrice,
      pieces: parsedPieces,
      pieceLabelEn: labels.en,
      pieceLabelBn: labels.bn,
      riceModifierId: rice?.id ?? '',
      riceLabelEn: rice?.labelEn ?? '',
      riceLabelBn: rice?.labelBn ?? '',
      riceGrams: rice?.riceGrams ?? 0,
      addOnIds: chosenAddOns.map((a) => a.id),
      addOnLabels: chosenAddOns.map((a) => a.labelEn),
      quantity: qty,
      unitPrice,
      lineTotal,
    });
  }

  const totalBoxes = Math.max(1, mainBoxes > 0 ? mainBoxes : totalItemCount);
  const remainingPlates = slot.maxCapacity - slot.bookedPlates;
  if (totalBoxes > remainingPlates) {
    return {
      ok: false,
      error:
        remainingPlates <= 0
          ? 'This meal slot is now sold out.'
          : `Only ${remainingPlates} meal pack(s) remain in this slot.`,
      status: 409,
    };
  }

  const freeDeliveryApplied =
    zone.freeDeliveryMinBoxes > 0 && totalBoxes >= zone.freeDeliveryMinBoxes;
  const deliveryFee = freeDeliveryApplied ? 0 : zone.deliveryFee;

  let discountAmount = 0;
  let appliedPromoCode: string | undefined;
  let appliedPromoId: string | undefined;
  if (promoCodeRaw && String(promoCodeRaw).trim()) {
    const promoRes = evaluatePromoCode(store, promoCodeRaw, subtotal, phone);
    if (!promoRes.ok) {
      return { ok: false, error: promoRes.error, status: 400 };
    }
    discountAmount = promoRes.discountAmount;
    appliedPromoCode = promoRes.promo.code;
    appliedPromoId = promoRes.promo.id;
  }

  const totalAmount = Math.max(0, subtotal - discountAmount + packagingFee + deliveryFee);

  const profile = store.customers[phone];
  const forceFullAdvance = Boolean(
    profile && (profile.forceAdvance || profile.riskLevel === 'high')
  );

  let advanceRequired = 0;
  let advanceReason = 'Full Cash on Delivery (COD)';

  if (forceFullAdvance) {
    advanceRequired = totalAmount;
    advanceReason = 'Full MFS advance required for this phone profile';
  } else {
    const policy = store.brand.advancePolicy;
    if (policy.mode === 'fixed') {
      advanceRequired = Math.min(totalAmount, policy.fixedAdvance);
      advanceReason = `Fixed ৳${advanceRequired} MFS advance`;
    } else if (policy.mode === 'threshold_fixed' && totalAmount >= policy.thresholdAmount) {
      advanceRequired = Math.min(totalAmount, policy.fixedAdvance);
      advanceReason = `Orders ৳${policy.thresholdAmount}+ require ৳${advanceRequired} advance`;
    } else if (policy.mode === 'threshold_percent' && totalAmount >= policy.thresholdAmount) {
      advanceRequired = Math.min(
        totalAmount,
        Math.ceil((totalAmount * policy.percentAdvance) / 100)
      );
      advanceReason = `Orders ৳${policy.thresholdAmount}+ require ${policy.percentAdvance}% advance`;
    }

    if (itemMandatoryAdvance > advanceRequired) {
      advanceRequired = Math.min(totalAmount, itemMandatoryAdvance);
      advanceReason = `Special item mandatory ৳${advanceRequired} MFS advance`;
    }
  }

  return {
    ok: true,
    slot,
    zone,
    items,
    totalBoxes,
    subtotal,
    discountAmount,
    promoCode: appliedPromoCode,
    promoId: appliedPromoId,
    packagingFee,
    deliveryFee,
    freeDeliveryApplied,
    totalAmount,
    advanceRequired,
    advanceReason,
    forceFullAdvance,
  };
}
