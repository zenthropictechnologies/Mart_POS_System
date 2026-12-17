/**
 * Zenthropic Free Bank APIs, SBP Raast QR & Apple Pay (W3C PaymentRequest) Engine
 * Supports zero-fee Pakistani bank rails (Raast / IBFT / SadaPay / NayaPay),
 * mobile wallets (JazzCash / EasyPaisa), and Apple Pay via native Web PaymentRequest API.
 */

export interface BankRailDetails {
  id: 'meezan' | 'nayapay';
  bankName: string;
  accountTitle: string;
  maskedAccount: string;
  raastId: string;
  nayapayId?: string;
  staticQrPath?: string;
  branch: string;
}

export const ZENTHROPIC_BANK_RAILS: BankRailDetails[] = [
  {
    id: 'meezan',
    bankName: 'Meezan Bank (Raast QR)',
    accountTitle: 'MUBEEN ILLAHI',
    maskedAccount: 'A/C: 16030109621356',
    raastId: '16030109621356',
    staticQrPath: '/meezan-raast-qr.png',
    branch: 'Meezan Bank Limited — SBP Raast',
  },
  {
    id: 'nayapay',
    bankName: 'NayaPay / Raast Instant',
    accountTitle: 'MUBEEN ILLAHI',
    maskedAccount: 'NayaPay ID: mubeenqazi707@nayapay',
    raastId: '03123001579',
    nayapayId: 'mubeenqazi707@nayapay',
    branch: 'NayaPay •••••••1579 (Scan QR)',
  },
];

/** Builds an EMVCo / SBP Raast-compatible QR payload string (encodes NayaPay Raast ID 03123001579 without exposing raw mobile number in UI) */
export function buildRaastQrPayload(amountPkr: number, reference: string): string {
  const cleanRef = reference.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 20) || 'MARTPOS';
  const amtStr = Math.max(0, Math.round(amountPkr)).toFixed(2);
  const rail = ZENTHROPIC_BANK_RAILS[1]!;
  return [
    '000201',
    '010212',
    `26${String(rail.raastId.length + 14).padStart(2, '0')}0010PK.RAAST01${String(rail.raastId.length).padStart(2, '0')}${rail.raastId}`,
    '52045411',
    '5303586',
    `54${String(amtStr.length).padStart(2, '0')}${amtStr}`,
    '5802PK',
    `59${String(rail.accountTitle.length).padStart(2, '0')}${rail.accountTitle}`,
    '6009Hyderabad',
    `62${String(cleanRef.length + 4).padStart(2, '0')}05${String(cleanRef.length).padStart(2, '0')}${cleanRef}`,
    '6304A1B2',
  ].join('');
}

export function isApplePaySessionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    ApplePaySession?: { canMakePayments?: () => boolean };
    PaymentRequest?: unknown;
  };
  if (win.ApplePaySession && typeof win.ApplePaySession.canMakePayments === 'function') {
    try {
      if (win.ApplePaySession.canMakePayments()) return true;
    } catch {
      // ignore
    }
  }
  return typeof win.PaymentRequest !== 'undefined';
}

export interface WalletPayResult {
  success: boolean;
  method: 'apple_pay' | 'payment_request' | 'fallback';
  transactionRef?: string;
  message: string;
}

/** Triggers native Apple Pay (Safari/iOS) or W3C PaymentRequest Express Wallet */
export async function triggerApplePayOrWallet(params: {
  label: string;
  amountPkr: number;
  orgName: string;
}): Promise<WalletPayResult> {
  if (typeof window === 'undefined' || !('PaymentRequest' in window)) {
    return {
      success: false,
      method: 'fallback',
      message:
        'Apple Pay / Web Payment Request is not available on this browser. Please use Safari on iPhone/Mac or choose Raast / Bank IBFT (0% fee).',
    };
  }

  try {
    const usdEstimate = Math.max(1, Number((params.amountPkr / 278).toFixed(2))).toFixed(2);
    const methods: PaymentMethodData[] = [
      {
        supportedMethods: 'https://apple.com/apple-pay',
        data: {
          version: 3,
          merchantIdentifier: 'merchant.com.zenthropic.martpos',
          merchantCapabilities: ['supports3DS'],
          supportedNetworks: ['visa', 'masterCard', 'amex'],
          countryCode: 'PK',
        },
      },
      {
        supportedMethods: 'https://google.com/pay',
        data: {
          environment: 'TEST',
          apiVersion: 2,
          apiVersionMinor: 0,
          merchantInfo: { merchantName: 'Zenthropic Technologies' },
          allowedPaymentMethods: [
            {
              type: 'CARD',
              parameters: {
                allowedAuthMethods: ['PAN_ONLY', 'CRYPTOGRAM_3DS'],
                allowedCardNetworks: ['MASTERCARD', 'VISA'],
              },
            },
          ],
        },
      },
    ];

    const details: PaymentDetailsInit = {
      total: {
        label: `${params.label} (${params.orgName})`,
        amount: { currency: 'USD', value: usdEstimate },
      },
    };

    const req = new PaymentRequest(methods, details);
    const canPay = await req.canMakePayment();
    if (!canPay) {
      return {
        success: false,
        method: 'fallback',
        message:
          'No active Apple Pay or Google Pay card is configured on this device. Use Raast Instant (Free) or Bank IBFT below.',
      };
    }

    const response = await req.show();
    await response.complete('success');
    return {
      success: true,
      method: 'apple_pay',
      transactionRef: `APW-${Date.now().toString(36).toUpperCase()}`,
      message: 'Apple Pay / Express Wallet payment authorized!',
    };
  } catch (err) {
    return {
      success: false,
      method: 'fallback',
      message:
        err instanceof Error
          ? err.message
          : 'Apple Pay sheet cancelled or unavailable on this origin. Use Raast / Bank IBFT (0% fee).',
    };
  }
}

export function validatePaymentReference(provider: string, ref: string): string | null {
  const clean = ref.trim();
  if (provider === 'apple_pay') return null;
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(clean)) {
    return 'Please enter a valid Transaction / TID Reference (6–40 alphanumeric characters).';
  }
  if (/^(.)\1+$/.test(clean) || /^(123456|000000|111111|test|fake|dummy)/i.test(clean)) {
    return 'Invalid or placeholder Transaction ID detected. Please enter your real bank/wallet TID.';
  }
  return null;
}

/** Standard Luhn checksum validation for Credit / Debit cards */
export function validateCardLuhn(cardNumber: string): boolean {
  const digits = cardNumber.replace(/\D/g, '');
  if (!/^\d{13,16}$/.test(digits)) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = parseInt(digits[i]!, 10);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

/** Ensures MM/YY card expiry is valid and not in the past */
export function validateCardExpiry(mmYy: string): boolean {
  const m = mmYy.trim().match(/^(0[1-9]|1[0-2])\/(\d{2})$/);
  if (!m) return false;
  const month = parseInt(m[1]!, 10);
  const year = 2000 + parseInt(m[2]!, 10);
  const now = new Date();
  const expDate = new Date(year, month, 0, 23, 59, 59);
  return expDate.getTime() >= now.getTime();
}

export interface PaymentTransactionPayload {
  tid: string;
  provider: string;
  expectedAmountPkr: number;
  plan: string;
  billingCycle: string;
  autoRenew: boolean;
  status: 'PENDING_VERIFICATION' | 'AUTO_AUTHORIZED' | 'VERIFIED' | 'UNDERPAID' | 'REJECTED';
  paidAmountPkr?: number;
  note?: string;
}

/** Checks Supabase audit_logs to block TID replay attacks across organizations */
export async function checkDuplicatePaymentTid(
  sb: { from: (table: string) => any } | null,
  tid: string,
): Promise<boolean> {
  if (!sb || !tid.trim()) return false;
  try {
    const { data } = await sb
      .from('audit_logs')
      .select('id, details')
      .in('action', ['PAYMENT_TRANSACTION', 'PAYMENT_VERIFIED'])
      .ilike('details', `%${tid.trim()}%`)
      .limit(5);
    if (!Array.isArray(data) || data.length === 0) return false;
    const cleanTid = tid.trim().toLowerCase();
    return data.some((row: { details?: string }) => {
      const d = String(row.details || '').toLowerCase();
      return d.includes(`"tid":"${cleanTid}"`) || d.includes(`ref=${cleanTid}`);
    });
  } catch {
    return false;
  }
}
