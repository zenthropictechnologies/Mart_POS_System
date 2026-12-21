import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import type { LicenseStatus } from '@shared/types/licensing';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ParsedLicensePayload {
  orgId?: string;
  org?: string;
  plan?: string;
  maxCounters?: number;
  machineCode?: string;
  machine?: string;
  expiresAt?: string;
  exp?: string;
}

export function getStoredLicenseKey(orgId?: string): string | null {
  try {
    return localStorage.getItem(`martpos_license_key_${orgId || 'default'}`);
  } catch {
    return null;
  }
}

export function decodeEnterpriseKey(rawInput: string): {
  licenseKey: string;
  payload: ParsedLicensePayload;
} | null {
  let raw = rawInput.trim();
  if (!raw) return null;

  // Support .lic JSON file pasted directly
  if (raw.startsWith('{')) {
    try {
      const obj = JSON.parse(raw) as { licenseKey?: string } & ParsedLicensePayload;
      if (obj.licenseKey) {
        raw = obj.licenseKey.trim();
      } else if (obj.expiresAt || obj.exp) {
        return { licenseKey: `ZENT.${btoa(raw)}.LIC`, payload: obj };
      }
    } catch {
      return null;
    }
  }

  const parts = raw.split('.');
  if (parts.length === 3 && parts[0] === 'ZENT') {
    try {
      const jsonStr = atob(parts[1]!);
      const payload = JSON.parse(jsonStr) as ParsedLicensePayload;
      return { licenseKey: raw, payload };
    } catch {
      return null;
    }
  }

  // Support ZENT-<PLAN>-<BASE64> from Renewal Portal
  if (raw.startsWith('ZENT-') && raw.split('-').length >= 3) {
    return {
      licenseKey: raw,
      payload: {
        plan: raw.split('-')[1]?.toLowerCase(),
        expiresAt: new Date(Date.now() + 30 * 86400000).toISOString(),
      },
    };
  }

  return null;
}

export async function activateEnterpriseLicense(
  rawKey: string,
  currentOrg?: { orgId?: string; storeName?: string; username?: string },
): Promise<{ success: boolean; status?: LicenseStatus; error?: string }> {
  const decoded = decodeEnterpriseKey(rawKey);
  if (!decoded) {
    return { success: false, error: 'Invalid license key format. Expected ZENT.<payload>.<signature> or .lic JSON.' };
  }

  const { licenseKey, payload } = decoded;

  // Server-side cryptographic HMAC-SHA256 verification; legacy .SIGNED/.LIC allowed only if verified on server subscriptions
  let hasValidHmac = false;
  try {
    const verifyRes = await fetch('/api/license-ops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'verify', licenseKey }),
    });
    if (verifyRes.ok) {
      const verifyJson = (await verifyRes.json()) as { valid?: boolean };
      hasValidHmac = Boolean(verifyJson.valid);
    }
  } catch {
    hasValidHmac = false;
  }
  if (!hasValidHmac) {
    let verifiedOnServer = false;
    const sbCheck = getSupabase();
    if (sbCheck && isSupabaseConfigured && currentOrg?.orgId && UUID_REGEX.test(currentOrg.orgId)) {
      try {
        const { data: srvSub } = await sbCheck
          .from('subscriptions')
          .select('license_key, status')
          .eq('org_id', currentOrg.orgId)
          .maybeSingle();
        if (srvSub?.license_key === licenseKey && srvSub?.status === 'active') {
          verifiedOnServer = true;
        }
      } catch {
        // ignore
      }
    }
    if (!verifiedOnServer) {
      return {
        success: false,
        error: 'Invalid or tampered license signature. Please request a valid HMAC-signed key from Zenthropic.',
      };
    }
  }

  const expiresIso = payload.expiresAt || payload.exp;
  if (!expiresIso || Number.isNaN(new Date(expiresIso).getTime())) {
    return { success: false, error: 'License key does not contain a valid expiration date.' };
  }

  const msLeft = new Date(expiresIso).getTime() - Date.now();
  if (msLeft <= 0) {
    return { success: false, error: 'This license key has already expired.' };
  }

  if (
    payload.orgId &&
    currentOrg?.orgId &&
    UUID_REGEX.test(payload.orgId) &&
    UUID_REGEX.test(currentOrg.orgId) &&
    payload.orgId !== currentOrg.orgId
  ) {
    return { success: false, error: 'This license key belongs to a different organization.' };
  }

  const machine = payload.machineCode || payload.machine;
  if (machine && machine !== 'ANY' && machine !== 'MARTPOS-WEB-CLOUD-2026') {
    return { success: false, error: `License key is bound to machine "${machine}", not Web Cloud.` };
  }

  const plan = payload.plan || 'single';
  const maxCounters = Math.max(1, Number(payload.maxCounters ?? 1));
  const daysRemaining = Math.max(1, Math.ceil(msLeft / 86400000));
  const orgKey = currentOrg?.orgId || 'default';

  try {
    localStorage.setItem(`martpos_license_key_${orgKey}`, licenseKey);
    localStorage.setItem(
      `martpos_license_meta_${orgKey}`,
      JSON.stringify({ plan, maxCounters, expiresAt: expiresIso, activatedAt: new Date().toISOString() }),
    );
    const curUserRaw = localStorage.getItem('martpos_user');
    if (curUserRaw) {
      const curUser = JSON.parse(curUserRaw) as Record<string, unknown>;
      curUser.plan = plan;
      curUser.maxCounters = maxCounters;
      curUser.trialEndsAt = expiresIso;
      localStorage.setItem('martpos_user', JSON.stringify(curUser));
    }
  } catch {
    // ignore storage errors
  }

  const sb = getSupabase();
  if (sb && isSupabaseConfigured && currentOrg?.orgId && UUID_REGEX.test(currentOrg.orgId)) {
    await sb.from('subscriptions').upsert(
      {
        org_id: currentOrg.orgId,
        system_slug: 'mart_pos',
        plan,
        max_counters: maxCounters,
        license_key: licenseKey,
        expires_at: expiresIso,
        trial_ends_at: expiresIso,
        status: 'active',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'org_id' },
    );

    void sb.from('audit_logs').insert({
      org_id: currentOrg.orgId,
      org_name: currentOrg.storeName || 'Organization',
      actor: currentOrg.username || 'admin',
      actor_role: 'admin',
      action: 'LICENSE_ACTIVATED',
      details: `Activated ${plan} (${maxCounters} counters) until ${new Date(expiresIso).toLocaleDateString()}`,
      client_type: 'web',
    });
  }

  return {
    success: true,
    status: {
      status: 'VALID',
      is_active: true,
      days_remaining: daysRemaining,
      expires_at: expiresIso,
      customer_name: currentOrg?.storeName || payload.org || 'Organization',
      business_name: currentOrg?.storeName || payload.org || 'Organization',
      machine_code: 'MARTPOS-WEB-CLOUD-2026',
      message: `Enterprise License Active (${plan}, ${daysRemaining} day(s) remaining)`,
    },
  };
}
