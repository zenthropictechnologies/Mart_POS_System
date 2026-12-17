export type PlanId = 'free_trial' | 'offline_single' | 'single' | 'three_counters' | 'six_counters' | 'custom';
export type BillingCycle = 'monthly' | 'yearly';
export type SupportedCurrency = 'PKR' | 'USD' | 'AED' | 'SAR' | 'GBP' | 'EUR';
export type PaymentProvider =
  | 'apple_pay'
  | 'raast'
  | 'bank_transfer'
  | 'easypaisa'
  | 'jazzcash'
  | 'stripe';

export interface SubscriptionPlan {
  id: PlanId;
  name: string;
  tagline: string;
  minCounters: number;
  maxCounters: number | null; // null = unlimited (customizable >= 8)
  monthlyPkr: number;
  yearlyPkr: number;
  features: string[];
  popular?: boolean;
}

export const SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: 'free_trial',
    name: '7-Day Free Trial',
    tagline: 'Try full MartPOS features free for 7 days — no card required',
    minCounters: 1,
    maxCounters: 1,
    monthlyPkr: 0,
    yearlyPkr: 0,
    features: [
      '7 Days Full Access (1 Counter)',
      'Cloud Sync + Multi-Device',
      'Upgrade Anytime in Settings',
      'No Payment Required Now',
    ],
  },
  {
    id: 'offline_single',
    name: 'Offline Desktop (1 Counter)',
    tagline: '100% offline local SQLite mode — Desktop app only, single counter',
    minCounters: 1,
    maxCounters: 1,
    monthlyPkr: 5000,
    yearlyPkr: 50000,
    features: [
      '100% Offline SQLite (No Internet)',
      'Desktop App Only (1 Counter)',
      'Local Backups & Thermal Print',
      'Upgrade to Cloud Anytime',
    ],
  },
  {
    id: 'single',
    name: 'Single Counter',
    tagline: 'Ideal for single-checkout retail stores & boutiques',
    minCounters: 1,
    maxCounters: 1,
    monthlyPkr: 10000,
    yearlyPkr: 100000,
    features: [
      '1 POS Terminal (Desktop or Web)',
      'Offline SQLite + Cloud Backup',
      'Full Inventory, Khata & Reports',
      'Email & OTP Security',
    ],
  },
  {
    id: 'three_counters',
    name: 'Growth (3 Counters)',
    tagline: 'Built for busy mini-marts with multiple checkout lanes',
    minCounters: 3,
    maxCounters: 3,
    monthlyPkr: 20000,
    yearlyPkr: 220000,
    popular: true,
    features: [
      'Up to 3 Synced POS Counters',
      'Real-time Stock & Sales Mesh',
      'Role-Based Staff Accounts',
      'Priority Support',
    ],
  },
  {
    id: 'six_counters',
    name: 'SuperMart (6 Counters)',
    tagline: 'High-volume supermarkets & cash-and-carry stores',
    minCounters: 6,
    maxCounters: 6,
    monthlyPkr: 35000,
    yearlyPkr: 400000,
    features: [
      'Up to 6 Synced POS Counters',
      'Multi-Role Access Control',
      'Audit Logs & Shift Reconciliation',
      'Dedicated Cloud Tenant',
    ],
  },
  {
    id: 'custom',
    name: 'Enterprise Custom (8+ Counters)',
    tagline: 'Unlimited counters for hypermarkets & retail chains',
    minCounters: 8,
    maxCounters: null,
    monthlyPkr: 45000,
    yearlyPkr: 500000,
    features: [
      'Minimum 8 Counters (Unlimited Scale)',
      'Custom Hardware & Branch Sync',
      'Enterprise Signed License Key',
      '24/7 SLA & Dedicated Onboarding',
    ],
  },
];

// Approximate FX rates relative to 1 PKR for display in user-selected currency
export const CURRENCY_RATES: Record<SupportedCurrency, { symbol: string; rateFromPkr: number }> = {
  PKR: { symbol: 'Rs.', rateFromPkr: 1 },
  USD: { symbol: '$', rateFromPkr: 1 / 278 },
  AED: { symbol: 'AED ', rateFromPkr: 1 / 75.7 },
  SAR: { symbol: 'SAR ', rateFromPkr: 1 / 74.1 },
  GBP: { symbol: '£', rateFromPkr: 1 / 352 },
  EUR: { symbol: '€', rateFromPkr: 1 / 300 },
};

export function formatPlanPrice(
  amountPkr: number,
  currency: SupportedCurrency = 'PKR',
): string {
  const cfg = CURRENCY_RATES[currency];
  const converted = Math.round(amountPkr * cfg.rateFromPkr);
  return `${cfg.symbol} ${converted.toLocaleString()}`;
}

export const PAYMENT_PROVIDERS: Array<{
  id: PaymentProvider;
  name: string;
  subtitle: string;
  badge?: string;
}> = [
  { id: 'raast', name: 'Raast Instant (Free SBP)', subtitle: 'Zero-fee Bank-to-Bank QR & IBAN Instant Transfer', badge: 'FREE' },
  { id: 'bank_transfer', name: 'Bank IBFT (Meezan / HBL / UBL)', subtitle: 'Direct IBFT Transfer + SadaPay / NayaPay', badge: 'FREE' },
  { id: 'apple_pay', name: 'Apple Pay / Wallet Pay', subtitle: 'Safari Apple Pay & W3C Express Checkout' },
  { id: 'easypaisa', name: 'EasyPaisa', subtitle: 'Instant Mobile Wallet Checkout' },
  { id: 'jazzcash', name: 'JazzCash', subtitle: 'Mobile Account / MPIN Checkout' },
  { id: 'stripe', name: 'Stripe (Card / Global)', subtitle: 'Visa, Mastercard, International Cards' },
];
