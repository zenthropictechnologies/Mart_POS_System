export type PaidPlanId =
  | 'offline_single'
  | 'single'
  | 'three_counters'
  | 'six_counters'
  | 'custom';

export type BillingCycle = 'monthly' | 'yearly';

export interface OfficialPlanPricing {
  planId: PaidPlanId;
  planName: string;
  monthlyPkr: number;
  yearlyPkr: number;
  defaultCounters: number;
}

export const OFFICIAL_PAID_PLANS: Record<PaidPlanId, OfficialPlanPricing> = {
  offline_single: {
    planId: 'offline_single',
    planName: 'Offline Desktop (1 Counter)',
    monthlyPkr: 5000,
    yearlyPkr: 50000,
    defaultCounters: 1,
  },
  single: {
    planId: 'single',
    planName: 'Single Counter',
    monthlyPkr: 10000,
    yearlyPkr: 100000,
    defaultCounters: 1,
  },
  three_counters: {
    planId: 'three_counters',
    planName: 'Growth (3 Counters)',
    monthlyPkr: 20000,
    yearlyPkr: 220000,
    defaultCounters: 3,
  },
  six_counters: {
    planId: 'six_counters',
    planName: 'SuperMart (6 Counters)',
    monthlyPkr: 35000,
    yearlyPkr: 400000,
    defaultCounters: 6,
  },
  custom: {
    planId: 'custom',
    planName: 'Enterprise Custom (8+ Counters)',
    monthlyPkr: 45000,
    yearlyPkr: 500000,
    defaultCounters: 8,
  },
};

export function resolveOfficialPlanPrice(
  planId: string | undefined,
  billingCycle: string | undefined,
): { planId: PaidPlanId; planName: string; amountPkr: number; billingCycle: BillingCycle; defaultCounters: number } | null {
  if (!planId || !(planId in OFFICIAL_PAID_PLANS)) {
    return null;
  }
  const plan = OFFICIAL_PAID_PLANS[planId as PaidPlanId];
  const cycle: BillingCycle = billingCycle === 'yearly' ? 'yearly' : 'monthly';
  const amountPkr = cycle === 'yearly' ? plan.yearlyPkr : plan.monthlyPkr;
  return {
    planId: plan.planId,
    planName: plan.planName,
    amountPkr,
    billingCycle: cycle,
    defaultCounters: plan.defaultCounters,
  };
}

const DEFAULT_ORIGIN = 'https://zenthropic-martpos-web.vercel.app';

export function sanitizeCheckoutOrigin(rawOrigin?: string): string {
  if (!rawOrigin) return DEFAULT_ORIGIN;
  try {
    const parsed = new URL(rawOrigin);
    if (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'zenthropic-martpos-web.vercel.app' ||
      parsed.hostname === 'zenthropic-technologies.vercel.app' ||
      (parsed.protocol === 'https:' && parsed.hostname.endsWith('.vercel.app') && parsed.hostname.includes('zenthropic'))
    ) {
      return parsed.origin;
    }
  } catch {
    // Fallback to default origin
  }
  return DEFAULT_ORIGIN;
}
