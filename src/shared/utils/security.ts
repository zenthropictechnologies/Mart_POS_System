/**
 * Shared Security, Cryptographic Signing & Input Validation Utilities
 * Used across MartPOS Web, Master Console, and Desktop Renderer.
 */

export interface CountryDialOption {
  iso: string;
  name: string;
  code: string;
  minDigits: number;
  maxDigits: number;
  example: string;
}

export const COUNTRY_DIAL_CODES: CountryDialOption[] = [
  { iso: 'PK', name: 'Pakistan', code: '+92', minDigits: 10, maxDigits: 10, example: '3001234567' },
  { iso: 'AE', name: 'United Arab Emirates', code: '+971', minDigits: 9, maxDigits: 9, example: '501234567' },
  { iso: 'SA', name: 'Saudi Arabia', code: '+966', minDigits: 9, maxDigits: 9, example: '501234567' },
  { iso: 'GB', name: 'United Kingdom', code: '+44', minDigits: 10, maxDigits: 10, example: '7700900123' },
  { iso: 'US', name: 'United States / Canada', code: '+1', minDigits: 10, maxDigits: 10, example: '4155550132' },
  { iso: 'IN', name: 'India', code: '+91', minDigits: 10, maxDigits: 10, example: '9876543210' },
  { iso: 'BD', name: 'Bangladesh', code: '+880', minDigits: 10, maxDigits: 10, example: '1712345678' },
  { iso: 'MY', name: 'Malaysia', code: '+60', minDigits: 9, maxDigits: 10, example: '123456789' },
  { iso: 'SG', name: 'Singapore', code: '+65', minDigits: 8, maxDigits: 8, example: '81234567' },
  { iso: 'QA', name: 'Qatar', code: '+974', minDigits: 8, maxDigits: 8, example: '55123456' },
  { iso: 'KW', name: 'Kuwait', code: '+965', minDigits: 8, maxDigits: 8, example: '50123456' },
  { iso: 'OM', name: 'Oman', code: '+968', minDigits: 8, maxDigits: 8, example: '91234567' },
  { iso: 'BH', name: 'Bahrain', code: '+973', minDigits: 8, maxDigits: 8, example: '36123456' },
  { iso: 'TR', name: 'Turkey', code: '+90', minDigits: 10, maxDigits: 10, example: '5321234567' },
  { iso: 'DE', name: 'Germany', code: '+49', minDigits: 10, maxDigits: 11, example: '15123456789' },
  { iso: 'AU', name: 'Australia', code: '+61', minDigits: 9, maxDigits: 9, example: '412345678' },
  { iso: 'CN', name: 'China', code: '+86', minDigits: 11, maxDigits: 11, example: '13800138000' },
];

export const VALIDATION_REGEX = {
  orgName: /^[A-Za-z0-9][A-Za-z0-9\s&.,'()-]{1,79}$/,
  fullName: /^[A-Za-z][A-Za-z\s.'-]{1,79}$/,
  usernameOrEmail: /^(?:[A-Za-z0-9._-]{3,40}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})$/,
  usernameOnly: /^[A-Za-z0-9._-]{3,40}$/,
  email: /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/,
  strongPassword: /^(?=.*[A-Za-z])(?=.*\d).{6,64}$/,
  otp6: /^\d{6}$/,
  phoneDigits: /^\d{7,14}$/,
};

export function validatePhoneWithCountry(
  countryCode: string,
  localNumber: string,
): { valid: boolean; e164: string; error?: string } {
  const digits = localNumber.replace(/\D/g, '').replace(/^0+/, '');
  const country = COUNTRY_DIAL_CODES.find((c) => c.code === countryCode) ?? COUNTRY_DIAL_CODES[0]!;
  if (!digits) {
    return { valid: false, e164: '', error: 'Please enter a valid phone number.' };
  }
  if (digits.length < country.minDigits || digits.length > country.maxDigits) {
    return {
      valid: false,
      e164: '',
      error: `Phone number for ${country.name} (${country.code}) must be ${
        country.minDigits === country.maxDigits
          ? `${country.minDigits} digits`
          : `${country.minDigits}-${country.maxDigits} digits`
      } (e.g. ${country.example}).`,
    };
  }
  return { valid: true, e164: `${country.code}${digits}` };
}

/** Escape untrusted strings before interpolating into HTML print templates */
export function escapeHtml(input: unknown): string {
  const str = String(input ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const LICENSE_SIGNING_SECRET = 'ZENTHROPIC_MARTPOS_HMAC_2026_HYD_PK_V3';

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeHmacSha256Hex(message: string, secret = LICENSE_SIGNING_SECRET): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return toHex(sig);
}

export async function signEnterpriseLicensePayload(payload: Record<string, unknown>): Promise<string> {
  const payloadB64 = btoa(JSON.stringify(payload));
  const sig = await computeHmacSha256Hex(payloadB64);
  return `ZENT.${payloadB64}.${sig}`;
}

export async function verifyEnterpriseLicenseSignature(licenseKey: string): Promise<boolean> {
  const parts = licenseKey.trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'ZENT') return false;
  const payloadB64 = parts[1] || '';
  const sig = parts[2] || '';
  if (!/^[a-f0-9]{64}$/i.test(sig)) return false;
  const expected = await computeHmacSha256Hex(payloadB64);
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ sig.toLowerCase().charCodeAt(i);
  }
  return diff === 0;
}

/** Salted PBKDF2-SHA256 password hashing for Web staff credentials */
export async function hashStaffPassword(password: string): Promise<string> {
  const enc = new TextEncoder();
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const saltHex = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const keyMat = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
    keyMat,
    256,
  );
  return `pbkdf2_sha256$${saltHex}$${toHex(bits)}`;
}

export async function verifyStaffPassword(password: string, stored: string): Promise<boolean> {
  if (!stored) return false;
  if (!stored.startsWith('pbkdf2_sha256$')) {
    return password === stored;
  }
  const parts = stored.split('$');
  if (parts.length !== 3) return false;
  const saltHex = parts[1]!;
  const expectedHex = parts[2]!;
  const saltBytes = new Uint8Array(saltHex.match(/.{1,2}/g)?.map((h) => parseInt(h, 16)) ?? []);
  const enc = new TextEncoder();
  const keyMat = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
    keyMat,
    256,
  );
  const actualHex = toHex(bits);
  if (actualHex.length !== expectedHex.length) return false;
  let diff = 0;
  for (let i = 0; i < actualHex.length; i++) {
    diff |= actualHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
  }
  return diff === 0;
}
