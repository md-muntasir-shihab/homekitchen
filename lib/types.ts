export type MealType = 'breakfast' | 'lunch' | 'snacks' | 'dinner' | 'sehri' | 'feast';
export type SlotStatus = 'open' | 'paused' | 'closed';
export type MfsProvider = 'bkash' | 'nagad' | 'rocket';
export type AdvanceRuleMode = 'cod_only' | 'fixed' | 'threshold_fixed' | 'threshold_percent';
export type RiskLevel = 'new' | 'trusted' | 'medium' | 'high' | 'blacklisted';
export type StaffRole = 'owner' | 'manager' | 'kitchen_staff';
export type MenuUnitType = 'piece' | 'plate' | 'bowl' | 'box';
export type MenuCategory = string;

export interface MenuCategoryConfig {
  id: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  sortOrder: number;
  active: boolean;
}

export type KitchenIngredientUnit = 'g' | 'kg' | 'ml' | 'L' | 'pcs';

export interface KitchenIngredientRule {
  id: string;
  nameEn: string;
  nameBn: string;
  amountPerUnit: number;
  unit: KitchenIngredientUnit;
}

export interface KitchenFormulaConfig {
  bufferPercent: number;
  byDish: Record<string, KitchenIngredientRule[]>;
}

export type SettlementPaymentMethod = 'cash' | 'bkash' | 'nagad' | 'rocket' | 'bank';

export interface RiderSettlementRecord {
  id: string;
  riderId: string;
  riderName: string;
  date: string;
  deliveredCount: number;
  codCollected: number;
  riderEarnings: number;
  netCashHandedOver: number;
  netPayableToRider?: number;
  paymentMethod: SettlementPaymentMethod;
  paymentTrxId?: string;
  paymentNote?: string;
  settledBy: string;
  settledAt: string;
}

export type RiderActivityAction =
  | 'assigned'
  | 'out_for_delivery'
  | 'delivered'
  | 'returned'
  | 'unreachable'
  | 'cancelled'
  | 'settled';

export interface RiderActivityLog {
  id: string;
  riderId: string;
  riderName: string;
  action: RiderActivityAction;
  orderId?: string;
  boxToken?: string;
  customerName?: string;
  customerPhone?: string;
  zoneName?: string;
  messAddress?: string;
  reason?: string;
  note?: string;
  codCollected?: number;
  earningsImpact?: number;
  paymentMethod?: SettlementPaymentMethod;
  paymentTrxId?: string;
  createdAt: string;
}

export interface RiderLiveLocation {
  lat: number;
  lng: number;
  accuracy?: number;
  updatedAt: string;
  sharing: boolean;
}

export type PaymentStatus = 'cod_only' | 'pending_verify' | 'verified' | 'flagged_fake';
export type OrderStatus =
  | 'pending'
  | 'approved'
  | 'packed'
  | 'out_for_delivery'
  | 'delivered'
  | 'unreachable'
  | 'returned'
  | 'cancelled'
  | 'rejected';
export type RefundStatus = 'none' | 'refund_due' | 'refunded';

export type ExpenseCategory = 'bazaar' | 'packaging' | 'gas' | 'rider' | 'other';
export type NotificationType =
  | 'new_order'
  | 'suspicious_trx'
  | 'high_risk_order'
  | 'customer_unreachable'
  | 'student_cancelled'
  | 'slot_capacity_alert'
  | 'zone_completed';

export interface MfsAccount {
  provider: MfsProvider;
  label: string;
  number: string;
  accountType: 'Personal' | 'Merchant';
  active: boolean;
}

export interface AdvancePolicy {
  mode: AdvanceRuleMode;
  thresholdAmount: number;
  fixedAdvance: number;
  percentAdvance: number;
}

export interface HeroConfig {
  eyebrow: string;
  eyebrowBn?: string;
  headline: string;
  headlineBn: string;
  subheadline: string;
  subheadlineBn?: string;
  ctaLabel: string;
  ctaLabelBn?: string;
  secondaryCtaLabel: string;
  imageUrl: string;
  highlightNote: string;
  highlightNoteBn?: string;
}

export interface StoryHighlight {
  titleEn: string;
  titleBn: string;
  descriptionEn: string;
  descriptionBn: string;
}

export interface StoryConfig {
  eyebrowEn: string;
  eyebrowBn: string;
  headlineEn: string;
  headlineBn: string;
  subtitleEn: string;
  subtitleBn: string;
  imageUrl: string;
  paragraphsEn: string[];
  paragraphsBn: string[];
  highlights: StoryHighlight[];
  kitchenNoteEn: string;
  kitchenNoteBn: string;
  founderSignoffEn: string;
  founderSignoffBn: string;
}

export interface BrandConfig {
  brandName: string;
  brandNameEn: string;
  tagline: string;
  logoUrl: string;
  accentColor: string;
  helpline: string;
  announcement: string;
  announcementEn?: string;
  campusName: string;
  baseLat: number;
  baseLng: number;
  hero: HeroConfig;
  story?: StoryConfig;
  mfsAccounts: MfsAccount[];
  advancePolicy: AdvancePolicy;
  updatedAt: string;
}

export interface DeliveryZone {
  id: string;
  code: string;
  name: string;
  nameBn: string;
  deliveryFee: number;
  freeDeliveryMinBoxes: number;
  active: boolean;
  sampleLat: number;
  sampleLng: number;
}

export interface MealSlot {
  id: string;
  title: string;
  titleBn: string;
  mealType: MealType;
  status: SlotStatus;
  cutoffIso: string;
  deliveryWindow: string;
  deliveryStartTime?: string;
  deliveryEndTime?: string;
  closedByCutoff?: boolean;
  cutoffExpiredAt?: string;
  maxCapacity: number;
  bookedPlates: number;
  zoneCounters: Record<string, number>;
  autoResetDaily?: boolean;
  dailyCutoffTime?: string;
  lastAutoResetDate?: string;
  dailyResetAt?: string;
}

export type PromoDiscountType = 'fixed' | 'percent';

export interface PromoCode {
  id: string;
  code: string;
  descriptionEn: string;
  descriptionBn: string;
  discountType: PromoDiscountType;
  discountValue: number;
  minOrderAmount: number;
  maxDiscount?: number;
  usageLimit?: number;
  usedCount: number;
  firstOrderOnly?: boolean;
  expiresAt?: string;
  active: boolean;
  createdAt: string;
}

export interface PublicPromoSummary {
  code: string;
  descriptionEn: string;
  descriptionBn: string;
  discountType: PromoDiscountType;
  discountValue: number;
  minOrderAmount: number;
  maxDiscount?: number;
  firstOrderOnly?: boolean;
}

export interface PieceVariant {
  pieces: number;
  labelEn: string;
  labelBn: string;
  price: number;
  popular?: boolean;
  enabled: boolean;
}

export interface RiceModifier {
  id: string;
  labelEn: string;
  labelBn: string;
  priceDelta: number;
  riceGrams: number;
  enabled: boolean;
}

export interface AddOnItem {
  id: string;
  labelEn: string;
  labelBn: string;
  price: number;
  enabled: boolean;
}

export interface MenuItem {
  id: string;
  slotIds: string[];
  nameEn: string;
  nameBn: string;
  description: string;
  descriptionBn?: string;
  category: MenuCategory;
  photoUrl: string;
  unitType: MenuUnitType;
  baseUnitPrice: number;
  unitCost?: number;
  allowHalfStep: boolean;
  step: number;
  minQuantity: number;
  maxQuantity: number;
  recommendedAmounts: number[];
  packagingFee: number;
  mandatoryAdvance: boolean;
  mandatoryAdvanceAmount: number;
  active: boolean;
  variants: PieceVariant[];
  riceModifiers: RiceModifier[];
  addOns: AddOnItem[];
}

export interface OrderLineItem {
  menuItemId: string;
  menuItemNameEn: string;
  menuItemNameBn: string;
  category: MenuCategory;
  unitType: MenuUnitType;
  baseUnitPrice: number;
  pieces: number;
  pieceLabelEn: string;
  pieceLabelBn: string;
  riceModifierId: string;
  riceLabelEn: string;
  riceLabelBn: string;
  riceGrams: number;
  addOnIds: string[];
  addOnLabels: string[];
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface OrderRecord {
  id: string;
  boxToken: string;
  slotId: string;
  slotTitle: string;
  customerName: string;
  customerPhone: string;
  zoneCode: string;
  zoneName: string;
  messAddress: string;
  floorRoom: string;
  kitchenNote: string;
  deliveryNote: string;
  lat: number;
  lng: number;
  items: OrderLineItem[];
  totalBoxes: number;
  subtotal: number;
  discountAmount?: number;
  promoCode?: string;
  packagingFee: number;
  deliveryFee: number;
  freeDeliveryApplied: boolean;
  totalAmount: number;
  advanceRequired: number;
  advancePaid: number;
  codDue: number;
  mfsProvider?: MfsProvider;
  mfsSenderNumber?: string;
  mfsTrxId?: string;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  refundStatus: RefundStatus;
  refundTrxId?: string;
  refundedAt?: string;
  assignedRiderId?: string;
  assignedRiderName?: string;
  assignedRiderPhone?: string;
  cashCollectedByRider?: number;
  packedItemIndices?: number[];
  returnReason?: string;
  returnNote?: string;
  returnedAt?: string;
  returnedByRiderId?: string;
  placedAt: string;
  approvedAt?: string;
  packedAt?: string;
  deliveredAt?: string;
  cancelledAt?: string;
  idempotencyKey?: string;
  warningFlags: string[];
}

export interface CustomerPinRecord {
  lat: number;
  lng: number;
  label: string;
  at: string;
}

export interface CustomerProfile {
  phone: string;
  name: string;
  zoneCode: string;
  messAddress: string;
  floorRoom: string;
  savedDeliveryNote?: string;
  riskLevel: RiskLevel;
  forceAdvance: boolean;
  deliveredCount: number;
  ghostedCount: number;
  totalSpent: number;
  pastPins: CustomerPinRecord[];
  adminNotes: string;
  lastOrderId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RiderAccount {
  id: string;
  name: string;
  phone: string;
  username: string;
  passwordHash?: string;
  active: boolean;
  sessionVersion?: number;
  failedLoginAttempts?: number;
  lockedUntilIso?: string;
  passwordUpdatedAt?: string;
  commissionPerDelivery: number;
  shiftBonus: number;
  assignedZoneCodes: string[];
  liveLocation?: RiderLiveLocation;
  shiftSettledAt?: string;
  lastSettledNetCash?: number;
  createdAt: string;
}

export interface StaffUser {
  id: string;
  name: string;
  username: string;
  email?: string;
  role: StaffRole;
  passwordHash?: string;
  active: boolean;
  sessionVersion?: number;
  failedLoginAttempts?: number;
  lockedUntilIso?: string;
  passwordUpdatedAt?: string;
  createdAt: string;
}

export interface DailyExpense {
  id: string;
  date: string;
  category: ExpenseCategory;
  title: string;
  amount: number;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export interface AdminNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  priority: 'normal' | 'high' | 'critical';
  read: boolean;
  targetTab: 'orders' | 'riders' | 'slots' | 'kitchen';
  targetId?: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorName: string;
  actorRole: StaffRole;
  action: string;
  targetType:
    | 'order'
    | 'customer'
    | 'rider'
    | 'slot'
    | 'menu'
    | 'category'
    | 'kitchen'
    | 'brand'
    | 'staff'
    | 'expense'
    | 'promo'
    | 'backup';
  targetId: string;
  details: string;
  createdAt: string;
}

export interface HistoricalDayMetric {
  date: string;
  label: string;
  revenue: number;
  cost: number;
  profit: number;
  plates: number;
}

export interface StoreState {
  brand: BrandConfig;
  zones: DeliveryZone[];
  slots: MealSlot[];
  categories: MenuCategoryConfig[];
  menuItems: MenuItem[];
  kitchenFormulas: KitchenFormulaConfig;
  orders: OrderRecord[];
  customers: Record<string, CustomerProfile>;
  riders: RiderAccount[];
  riderSettlements: RiderSettlementRecord[];
  riderActivityLogs: RiderActivityLog[];
  staffUsers: StaffUser[];
  expenses: DailyExpense[];
  promoCodes: PromoCode[];
  notifications: AdminNotification[];
  auditLogs: AuditLogEntry[];
  historicalMetrics: HistoricalDayMetric[];
  usedTrxIds: Record<string, { orderId: string; boxToken: string; placedAt: string; amount: number }>;
  processedClientActions: string[];
  schemaVersion?: number;
  version: number;
}

export interface PublicOrderTrackPayload {
  order: {
    id: string;
    boxToken: string;
    slotTitle: string;
    customerName: string;
    customerPhone: string;
    zoneCode: string;
    zoneName: string;
    messAddress: string;
    floorRoom: string;
    deliveryNote: string;
    lat: number;
    lng: number;
    items: OrderLineItem[];
    totalBoxes: number;
    subtotal: number;
    discountAmount?: number;
    promoCode?: string;
    packagingFee: number;
    deliveryFee: number;
    freeDeliveryApplied: boolean;
    totalAmount: number;
    advanceRequired: number;
    advancePaid: number;
    codDue: number;
    mfsProvider?: MfsProvider;
    mfsTrxId?: string;
    paymentStatus: PaymentStatus;
    orderStatus: OrderStatus;
    refundStatus?: RefundStatus;
    slotCutoffIso?: string;
    canSelfCancel?: boolean;
    returnReason?: string;
    returnNote?: string;
    placedAt: string;
    approvedAt?: string;
    packedAt?: string;
    deliveredAt?: string;
    returnedAt?: string;
    cancelledAt?: string;
  };
  rider: {
    name: string;
    phone: string;
    liveLocation: RiderLiveLocation | null;
  } | null;
  brand: {
    brandName: string;
    brandNameEn: string;
    logoUrl?: string;
    helpline: string;
    accentColor: string;
    campusName: string;
    baseLat: number;
    baseLng: number;
  };
  serverTimeIso: string;
}

export interface PublicStorePayload {
  brand: BrandConfig;
  zones: DeliveryZone[];
  slots: MealSlot[];
  categories: MenuCategoryConfig[];
  menuItems: MenuItem[];
  activePromos?: PublicPromoSummary[];
  serverTimeIso: string;
}

export interface PhoneRiskResponse {
  phone: string;
  riskLevel: RiskLevel;
  blocked: boolean;
  forceFullAdvance: boolean;
  deliveredCount: number;
  ghostedCount: number;
  message: string;
  lastCompletedOrder?: {
    slotId: string;
    customerName?: string;
    zoneCode: string;
    messAddress: string;
    floorRoom: string;
    kitchenNote: string;
    deliveryNote: string;
    lat: number;
    lng: number;
    items: Array<{
      menuItemId: string;
      pieces: number;
      riceModifierId: string;
      addOnIds: string[];
      quantity: number;
    }>;
  } | null;
}

export const BD_PHONE_REGEX = /^01[3-9]\d{8}$/;

export const ACCENT_PRESETS = [
  { hex: '#B45309', name: 'Warm Amber' },
  { hex: '#111827', name: 'Matte Black' },
  { hex: '#15803D', name: 'Forest Green' },
  { hex: '#1D4ED8', name: 'Royal Blue' },
] as const;

export const IMAGE_PRESETS = [
  { label: 'Bangladeshi Meal Spread (Hero)', url: '/images/hero_bangladeshi_feast.jpg' },
  { label: 'Steamed Miniket Rice', url: '/images/meal_steamed_rice.jpg' },
  { label: 'Plain Shahi Polao', url: '/images/meal_plain_polao.jpg' },
  { label: 'Beef Bhuna', url: '/images/meal_beef_bhuna.jpg' },
  { label: 'Rui Fish Curry', url: '/images/meal_rui_fish_curry.jpg' },
  { label: 'Sonali Chicken Jhol', url: '/images/meal_chicken_curry.jpg' },
  { label: 'Thick Mosur Dal', url: '/images/meal_mosur_dal.jpg' },
  { label: 'Mustard Aloo Bhorta', url: '/images/meal_aloo_bhorta.jpg' },
  { label: 'Spiced Egg Bhuna', url: '/images/meal_egg_bhorta.jpg' },
] as const;

export const DELIVERY_NOTE_PRESETS_BN = [
  'গেটে এসে কল দেবেন',
  'দারোয়ানের কাছে দিয়ে যাবেন',
  'উপর তলায় দিয়ে যাবেন',
  'মসজিদ গলির উত্তর পাশে',
] as const;

export const DELIVERY_NOTE_PRESETS_EN = [
  'Call on arrival at gate',
  'Leave with gate guard',
  'Bring upstairs to room',
  'North side of mosque lane',
] as const;

export const DELIVERY_RETURN_REASONS = [
  { id: 'phone_off', labelEn: 'Phone off / No response', labelBn: 'ফোন বন্ধ / কল রিসিভ করেনি' },
  { id: 'wrong_address', labelEn: 'Wrong or unclear address', labelBn: 'ঠিকানা ভুল বা খুঁজে পাওয়া যায়নি' },
  { id: 'customer_refused', labelEn: 'Customer refused to receive', labelBn: 'কাস্টমার খাবার নিতে অস্বীকৃতি জানিয়েছে' },
  { id: 'gate_locked', labelEn: 'Gate / Mess locked', labelBn: 'গেট বা মেস বন্ধ ছিল' },
  { id: 'customer_cancelled', labelEn: 'Customer cancelled on spot', labelBn: 'কাস্টমার স্পটে অর্ডার বাতিল করেছে' },
  { id: 'cash_issue', labelEn: 'Cash / Payment issue', labelBn: 'টাকা বা পেমেন্ট সমস্যা' },
  { id: 'other', labelEn: 'Other delivery issue', labelBn: 'অন্যান্য সমস্যা' },
] as const;
