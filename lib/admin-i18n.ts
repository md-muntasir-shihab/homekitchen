import type { AdminLang } from '@/components/admin/types';
import type { OrderStatus, RiskLevel } from '@/lib/types';

export interface AdminCopy {
  brandAdmin: string;
  openStorefront: string;
  signOut: string;
  alerts: string;
  markAllRead: string;
  noAlerts: string;
  tabs: {
    orders: string;
    menu: string;
    hero_brand: string;
    slots_zones: string;
    kitchen: string;
    customers: string;
    accounts: string;
    setup: string;
  };
  datePresets: {
    today: string;
    yesterday: string;
    last7: string;
    all: string;
  };
  riskLabels: Record<RiskLevel, string>;
  statusLabels: Record<OrderStatus, string>;
  common: {
    save: string;
    saving: string;
    cancel: string;
    close: string;
    edit: string;
    delete: string;
    add: string;
    searchPlaceholder: string;
    sortBy: string;
    print: string;
    exportCsv: string;
    viewProfile: string;
    noResults: string;
  };
}

export const ADMIN_COPY: Record<AdminLang, AdminCopy> = {
  en: {
    brandAdmin: 'Admin Console',
    openStorefront: 'Open Storefront',
    signOut: 'Sign Out',
    alerts: 'Alerts',
    markAllRead: 'Mark all read',
    noAlerts: 'No new alerts.',
    tabs: {
      orders: 'Orders & MFS',
      menu: 'Menu',
      hero_brand: 'Hero & Brand',
      slots_zones: 'Meal Slots & Zones',
      kitchen: 'Kitchen Batch',
      customers: 'Customers CRM',
      accounts: 'Daily Accounts',
      setup: 'Setup & API',
    },
    datePresets: {
      today: 'Today',
      yesterday: 'Yesterday',
      last7: 'Last 7 Days',
      all: 'All Dates',
    },
    riskLabels: {
      trusted: 'Trusted',
      new: 'New',
      medium: 'Medium Risk',
      high: 'High Risk',
      blacklisted: 'Blacklisted',
    },
    statusLabels: {
      pending: 'Pending',
      approved: 'Approved',
      packed: 'Packed',
      out_for_delivery: 'Out for Delivery',
      delivered: 'Delivered',
      unreachable: 'Unreachable',
      returned: 'Returned',
      cancelled: 'Cancelled',
      rejected: 'Rejected',
    },
    common: {
      save: 'Save Changes',
      saving: 'Saving…',
      cancel: 'Cancel',
      close: 'Close',
      edit: 'Edit',
      delete: 'Delete',
      add: 'Add',
      searchPlaceholder: 'Search name, phone, token, address…',
      sortBy: 'Sort by',
      print: 'Print Sheet',
      exportCsv: 'Export CSV',
      viewProfile: 'Customer Profile',
      noResults: 'No matching records found.',
    },
  },
  bn: {
    brandAdmin: 'অ্যাডমিন প্যানেল',
    openStorefront: 'স্টোরফ্রন্ট দেখুন',
    signOut: 'লগ আউট',
    alerts: 'নোটিফিকেশন',
    markAllRead: 'সব পড়া হয়েছে',
    noAlerts: 'নতুন কোনো অ্যালার্ট নেই।',
    tabs: {
      orders: 'অর্ডার ও MFS',
      menu: 'মেনু',
      hero_brand: 'হিরো ও ব্র্যান্ড',
      slots_zones: 'মিল স্লট ও এরিয়া',
      kitchen: 'কিচেন ব্যাচ',
      customers: 'কাস্টমার CRM',
      accounts: 'দৈনিক হিসাব',
      setup: 'সেটআপ ও API',
    },
    datePresets: {
      today: 'আজ',
      yesterday: 'গতকাল',
      last7: 'গত ৭ দিন',
      all: 'সব তারিখ',
    },
    riskLabels: {
      trusted: 'বিশ্বস্ত',
      new: 'নতুন',
      medium: 'মাঝারি রিস্ক',
      high: 'হাই রিস্ক',
      blacklisted: 'ব্ল্যাকলিস্টেড',
    },
    statusLabels: {
      pending: 'পেন্ডিং',
      approved: 'অ্যাপ্রুভড',
      packed: 'প্যাকড',
      out_for_delivery: 'ডেলিভারিতে',
      delivered: 'ডেলিভার্ড',
      unreachable: 'পাওয়া যায়নি',
      returned: 'রিটার্ন',
      cancelled: 'বাতিল',
      rejected: 'রিজেক্টেড',
    },
    common: {
      save: 'সংরক্ষণ করুন',
      saving: 'সেভ হচ্ছে…',
      cancel: 'বাতিল',
      close: 'বন্ধ করুন',
      edit: 'এডিট',
      delete: 'মুছুন',
      add: 'যোগ করুন',
      searchPlaceholder: 'নাম, ফোন, টোকেন বা ঠিকানা খুঁজুন…',
      sortBy: 'সাজান',
      print: 'প্রিন্ট করুন',
      exportCsv: 'CSV ডাউনলোড',
      viewProfile: 'কাস্টমার প্রোফাইল',
      noResults: 'কোনো তথ্য পাওয়া যায়নি।',
    },
  },
};

export function getRiskStyle(risk: RiskLevel): {
  text: string;
  bg: string;
  border: string;
  dot: string;
} {
  switch (risk) {
    case 'trusted':
      return {
        text: 'text-emerald-800',
        bg: 'bg-emerald-50',
        border: 'border-emerald-200',
        dot: 'bg-emerald-600',
      };
    case 'medium':
      return {
        text: 'text-amber-800',
        bg: 'bg-amber-50',
        border: 'border-amber-200',
        dot: 'bg-amber-500',
      };
    case 'high':
      return {
        text: 'text-red-800',
        bg: 'bg-red-50',
        border: 'border-red-200',
        dot: 'bg-red-600',
      };
    case 'blacklisted':
      return {
        text: 'text-slate-100',
        bg: 'bg-slate-900',
        border: 'border-slate-900',
        dot: 'bg-red-400',
      };
    default:
      return {
        text: 'text-slate-700',
        bg: 'bg-slate-100',
        border: 'border-slate-200',
        dot: 'bg-slate-400',
      };
  }
}

export function getStatusStyle(status: OrderStatus): {
  text: string;
  bg: string;
  border: string;
} {
  switch (status) {
    case 'pending':
      return { text: 'text-amber-900', bg: 'bg-amber-50', border: 'border-amber-200' };
    case 'approved':
      return { text: 'text-blue-900', bg: 'bg-blue-50', border: 'border-blue-200' };
    case 'packed':
      return { text: 'text-indigo-900', bg: 'bg-indigo-50', border: 'border-indigo-200' };
    case 'out_for_delivery':
      return { text: 'text-purple-900', bg: 'bg-purple-50', border: 'border-purple-200' };
    case 'delivered':
      return { text: 'text-emerald-900', bg: 'bg-emerald-50', border: 'border-emerald-200' };
    case 'unreachable':
    case 'returned':
    case 'cancelled':
    case 'rejected':
      return { text: 'text-red-900', bg: 'bg-red-50', border: 'border-red-200' };
  }
}

const DHAKA_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Dhaka',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getLocalDateStr(isoOrDaysAgo: string | number = 0): string {
  if (typeof isoOrDaysAgo === 'number') {
    const d = new Date(Date.now() - isoOrDaysAgo * 86_400_000);
    return DHAKA_DATE_FMT.format(d);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDaysAgo)) {
    return isoOrDaysAgo;
  }
  const d = new Date(isoOrDaysAgo);
  if (Number.isNaN(d.getTime())) return '';
  return DHAKA_DATE_FMT.format(d);
}
