import type {
  AdminNotification,
  AuditLogEntry,
  BrandConfig,
  CustomerProfile,
  DailyExpense,
  DeliveryZone,
  HistoricalDayMetric,
  KitchenFormulaConfig,
  MealSlot,
  MenuCategoryConfig,
  MenuItem,
  OrderRecord,
  PromoCode,
  RiderAccount,
  RiderActivityLog,
  RiderSettlementRecord,
  StaffRole,
  StaffUser,
} from '@/lib/types';

export type AdminLang = 'en' | 'bn';

export interface AdminUserSession {
  userId: string;
  username: string;
  name: string;
  role: StaffRole;
}

export interface AdminStatePayload {
  brand: BrandConfig;
  zones: DeliveryZone[];
  slots: MealSlot[];
  categories: MenuCategoryConfig[];
  menuItems: MenuItem[];
  kitchenFormulas: KitchenFormulaConfig;
  orders: OrderRecord[];
  customers: Record<string, CustomerProfile>;
  riders: Omit<RiderAccount, 'passwordHash'>[];
  riderSettlements: RiderSettlementRecord[];
  riderActivityLogs: RiderActivityLog[];
  staffUsers: Omit<StaffUser, 'passwordHash'>[];
  expenses: DailyExpense[];
  promoCodes?: PromoCode[];
  notifications: AdminNotification[];
  auditLogs: AuditLogEntry[];
  historicalMetrics: HistoricalDayMetric[];
  version: number;
  serverTimeIso: string;
}

export type AdminActionRunner = (
  action: string,
  payload: Record<string, unknown>,
  successMessage?: string
) => Promise<boolean>;
