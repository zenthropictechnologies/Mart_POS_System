import React, { useEffect, useState } from 'react';
import { AlertTriangle, KeyRound, Lock, LogOut, RefreshCw } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { ENV_CONFIG } from '@/config/env';
import { LicenseRenewalPortal } from '@/features/licensing/LicenseRenewalPortal';
import { activateEnterpriseLicense } from '@/lib/licenseVerifier';
import { useLicensingStore } from '@/stores/licensingStore';
import type { PlanId } from '@shared/constants/plans';

interface LicenseCheckState {
  checking: boolean;
  locked: boolean;
  reason: string;
  daysRemaining: number | null;
  plan: string;
}

export function LicenseGate({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { currentUser, logout } = useAuthStore();
  const [state, setState] = useState<LicenseCheckState>({
    checking: true,
    locked: false,
    reason: '',
    daysRemaining: null,
    plan: 'free_trial',
  });
  const [keyInput, setKeyInput] = useState('');
  const [keyError, setKeyError] = useState<string | null>(null);
  const [activating, setActivating] = useState(false);
  const [showRenewalPortal, setShowRenewalPortal] = useState(false);

  const checkLicense = async (): Promise<void> => {
    if (!currentUser) {
      setState({ checking: false, locked: false, reason: '', daysRemaining: null, plan: 'free_trial' });
      return;
    }

    const sb = getSupabase();
    if (sb && isSupabaseConfigured && currentUser.orgId) {
      try {
        const [{ data: org }, { data: sub }] = await Promise.all([
          sb.from('organizations').select('status').eq('id', currentUser.orgId).maybeSingle(),
          sb
            .from('subscriptions')
            .select('plan, status, trial_ends_at, expires_at, license_key, max_counters')
            .eq('org_id', currentUser.orgId)
            .maybeSingle(),
        ]);

        if (org?.status === 'SUSPENDED') {
          setState({
            checking: false,
            locked: true,
            reason: 'Your organization license has been suspended by Zenthropic Master Admin.',
            daysRemaining: 0,
            plan: String(sub?.plan || 'free_trial'),
          });
          return;
        }

        if (sub) {
          try {
            if (sub.license_key && sub.status === 'active') {
              localStorage.setItem(`martpos_license_key_${currentUser.orgId}`, String(sub.license_key));
            } else if (!sub.license_key) {
              localStorage.removeItem(`martpos_license_key_${currentUser.orgId}`);
            }
            window.dispatchEvent(new Event('martpos-settings-updated'));
            void useLicensingStore.getState().loadStatus();
          } catch {
            // ignore
          }
          if (sub.status === 'cancelled' || sub.status === 'expired') {
            setState({
              checking: false,
              locked: true,
              reason: 'Your subscription has expired or been revoked. Please renew to continue.',
              daysRemaining: 0,
              plan: String(sub.plan),
            });
            return;
          }

          const effectiveEnd = sub.expires_at || sub.trial_ends_at;
          if (effectiveEnd) {
            const msLeft = new Date(String(effectiveEnd)).getTime() - Date.now();
            const daysLeft = Math.ceil(msLeft / 86400000);
            if (msLeft <= 0) {
              setState({
                checking: false,
                locked: true,
                reason:
                  sub.plan === 'free_trial'
                    ? 'Your 7-day free trial has ended. Enter an Enterprise License Key to continue.'
                    : 'Your MartPOS license has expired. Please renew to restore access.',
                daysRemaining: 0,
                plan: String(sub.plan),
              });
              return;
            }
            setState({
              checking: false,
              locked: false,
              reason: '',
              daysRemaining: daysLeft,
              plan: String(sub.plan),
            });
            return;
          }
        }
      } catch {
        // Fallback to local trial timestamp if transient network issue
      }
    }

    // Fallback check against currentUser.trialEndsAt
    if (currentUser.trialEndsAt) {
      const msLeft = new Date(currentUser.trialEndsAt).getTime() - Date.now();
      const daysLeft = Math.ceil(msLeft / 86400000);
      if (msLeft <= 0) {
        setState({
          checking: false,
          locked: true,
          reason: 'Your 7-day trial has expired. Please activate an Enterprise License Key.',
          daysRemaining: 0,
          plan: currentUser.plan || 'free_trial',
        });
        return;
      }
      setState({
        checking: false,
        locked: false,
        reason: '',
        daysRemaining: daysLeft,
        plan: currentUser.plan || 'free_trial',
      });
      return;
    }

    setState({ checking: false, locked: false, reason: '', daysRemaining: 7, plan: currentUser.plan || 'free_trial' });
  };

  useEffect(() => {
    void checkLicense();
  }, [currentUser?.orgId]);

  const handleActivateKey = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setKeyError(null);
    setActivating(true);

    if (ENV_CONFIG.apiUrl) {
      try {
        const res = await fetch(`${ENV_CONFIG.apiUrl}/api/v1/licensing/activate-key`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-org-id': currentUser?.orgId || '',
          },
          body: JSON.stringify({ licenseKey: keyInput.trim() }),
        });
        const json = (await res.json()) as { success?: boolean; error?: string };
        if (res.ok && json.success) {
          setActivating(false);
          await checkLicense();
          return;
        }
      } catch {
        // Fallback to direct verified activation
      }
    }

    const res = await activateEnterpriseLicense(keyInput.trim(), currentUser ?? undefined);
    setActivating(false);
    if (!res.success) {
      setKeyError(res.error || 'Invalid or expired license key.');
      return;
    }
    await checkLicense();
  };

  if (state.locked) {
    if (showRenewalPortal) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <LicenseRenewalPortal
            defaultOrgName={currentUser?.storeName || ''}
            defaultEmail={currentUser?.username || ''}
            defaultPlan={(state.plan as PlanId) || 'offline_single'}
            onBack={() => setShowRenewalPortal(false)}
            onSuccess={() => {
              setShowRenewalPortal(false);
              void checkLicense();
            }}
          />
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 text-slate-900">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xl p-7 space-y-5">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-2xl bg-rose-500/10 text-rose-600 flex items-center justify-center">
              <Lock className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-black">License Expired / Locked</h1>
              <p className="text-xs text-slate-500">{currentUser?.storeName}</p>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {state.reason}
          </div>

          {keyError && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
              {keyError}
            </div>
          )}

          <form onSubmit={(e) => void handleActivateKey(e)} className="space-y-3">
            <label className="block text-xs font-bold text-slate-700">
              Enter Enterprise License Key
            </label>
            <div className="relative">
              <KeyRound className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="ZENT.xxxx.xxxx"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={activating}
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm"
            >
              {activating ? 'Verifying Signature...' : 'Activate License Key'}
            </button>
            <button
              type="button"
              onClick={() => setShowRenewalPortal(true)}
              className="w-full py-2 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 font-bold text-xs"
            >
              Renew License / Upgrade Package & Restore DB
            </button>
          </form>

          <div className="flex items-center justify-between pt-3 border-t border-slate-200 text-xs">
            <button
              type="button"
              onClick={() => void checkLicense()}
              className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 font-semibold"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Re-check Status
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 text-rose-600 hover:text-rose-700 font-semibold"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full w-full">
      {state.daysRemaining !== null && state.daysRemaining <= 7 && state.daysRemaining > 0 && (
        <div className="bg-amber-500 text-slate-950 px-4 py-1.5 text-xs font-bold flex items-center justify-center gap-2 shrink-0">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            Renewal Notice: Your MartPOS {state.plan === 'free_trial' ? '7-Day Free Trial' : 'License'} expires in{' '}
            {state.daysRemaining} day(s). Renew before expiry to avoid service lockout.
          </span>
        </div>
      )}
      <div className="flex-1 min-h-0">{children}</div>
    </div>
  );
}
