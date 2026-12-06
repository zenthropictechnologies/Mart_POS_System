import crypto from 'node:crypto';

const LICENSE_SIGNING_SECRET =
  process.env.LICENSE_SIGNING_SECRET || 'zenthropic-enterprise-hmac-2026-martpos-secret';

export interface SignedLicensePayload {
  orgId: string;
  plan: string;
  maxCounters: number;
  expiresAt: string; // ISO date
  machineCode?: string;
  issuedAt: string;
}

function encodeBase64Url(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64url');
}

function decodeBase64Url(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function signData(data: string): string {
  return crypto
    .createHmac('sha256', LICENSE_SIGNING_SECRET)
    .update(data)
    .digest('base64url')
    .slice(0, 24);
}

/**
 * Generates an enterprise tamper-proof license key (no JSON files needed).
 * Format: ZENT.<base64url-payload>.<hmac-sha256-sig>
 */
export function generateEnterpriseLicenseKey(payload: SignedLicensePayload): string {
  const encoded = encodeBase64Url(JSON.stringify(payload));
  const signature = signData(encoded);
  return `ZENT.${encoded}.${signature}`;
}

/**
 * Verifies signature, expiry, and optional hardware binding using timing-safe comparison.
 */
export function verifyEnterpriseLicenseKey(
  key: string,
  expectedMachineCode?: string,
): { valid: boolean; reason?: string; payload?: SignedLicensePayload } {
  const trimmed = key.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts[0] !== 'ZENT') {
    return { valid: false, reason: 'Invalid enterprise license key format.' };
  }

  const encoded = parts[1]!;
  const providedSig = parts[2]!;
  const expectedSig = signData(encoded);

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'Tampered or counterfeit license signature detected.' };
  }

  try {
    const payload = JSON.parse(decodeBase64Url(encoded)) as SignedLicensePayload;
    if (new Date(payload.expiresAt).getTime() < Date.now()) {
      return { valid: false, reason: 'License key has expired.', payload };
    }
    if (
      payload.machineCode &&
      expectedMachineCode &&
      payload.machineCode !== expectedMachineCode
    ) {
      return {
        valid: false,
        reason: 'License is bound to a different hardware terminal.',
        payload,
      };
    }
    return { valid: true, payload };
  } catch {
    return { valid: false, reason: 'Corrupted license payload.' };
  }
}
