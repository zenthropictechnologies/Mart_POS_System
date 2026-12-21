/**
 * Auth Store — MartPOS Cloud (Organization + Role-Based Auth, Zero Demo Logins)
 */

import { create } from 'zustand';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { claimOrgSession, releaseOrgSession } from '@/lib/sessionLock';
import { hydrateOrgSnapshotFromCloud } from '@/lib/martposWebAdapter';
import { hashStaffPassword, verifyStaffPassword } from '@shared/utils/security';
import { SUBSCRIPTION_PLANS } from '@shared/constants/plans';

const LOGIN_ATTEMPT_TRACKER = new Map<string, { count: number; lockedUntil: number }>();

function checkRateLimit(key: string): string | null {
  const rec = LOGIN_ATTEMPT_TRACKER.get(key);
  if (!rec) return null;
  if (rec.lockedUntil > Date.now()) {
    const secs = Math.ceil((rec.lockedUntil - Date.now()) / 1000);
    return `Too many failed login attempts. Please wait ${secs}s before trying again.`;
  }
  return null;
}

function recordFailedAttempt(key: string): void {
  const rec = LOGIN_ATTEMPT_TRACKER.get(key) ?? { count: 0, lockedUntil: 0 };
  const nextCount = rec.count + 1;
  LOGIN_ATTEMPT_TRACKER.set(key, {
    count: nextCount,
    lockedUntil: nextCount >= 5 ? Date.now() + 60_000 : 0,
  });
}

function clearFailedAttempts(key: string): void {
  LOGIN_ATTEMPT_TRACKER.delete(key);
}
import { ENV_CONFIG } from '@/config/env';
import type { BillingCycle, PaymentProvider, PlanId } from '@shared/constants/plans';

export type StaffRole = 'admin' | 'store_manager' | 'cashier' | 'finance';

export interface WebUser {
  id: number | string;
  username: string;
  fullName: string;
  full_name: string;
  storeName: string;
  role: StaffRole;
  orgId: string;
  plan?: PlanId;
  billingCycle?: BillingCycle;
  maxCounters?: number;
  paymentProvider?: PaymentProvider;
  trialEndsAt?: string;
  supabaseId?: string;
  allowed_modules?: string[];
  assigned_counter?: string;
}

export interface StaffAccount {
  id: string;
  orgId: string;
  orgName: string;
  username: string;
  fullName: string;
  password: string;
  role: StaffRole;
  allowed_modules?: string[];
  assigned_counter?: string;
  createdAt: string;
}

export interface RegisterOrgInput {
  fullName: string;
  storeName: string;
  email: string;
  phone?: string;
  password: string;
  plan: PlanId;
  billingCycle: BillingCycle;
  maxCounters: number;
  paymentProvider: PaymentProvider;
  paymentRef?: string;
  autoRenew?: boolean;
}

export interface RoleLoginInput {
  orgName: string;
  username: string;
  password: string;
  role: StaffRole;
}

interface AuthState {
  user: WebUser | null;
  currentUser: WebUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  isLoading: boolean;
  isLogoutModalOpen: boolean;

  can: (permission?: string) => boolean;
  canAccessModule: (moduleId?: string) => boolean;
  applyLivePermissions: (updates: {
    allowed_modules?: string[];
    role?: StaffRole;
    is_active?: boolean;
    assigned_counter?: string;
  }) => void;

  initAuth: () => Promise<void>;
  sendOtp: (target: string, channel: 'email' | 'phone') => Promise<{ success: boolean; previewCode?: string; error?: string }>;
  verifyOtp: (target: string, code: string) => Promise<{ success: boolean; error?: string }>;
  register: (input: RegisterOrgInput) => Promise<{ success: boolean; error?: string }>;
  loginWithRole: (input: RoleLoginInput) => Promise<{ success: boolean; error?: string }>;
  loginWithGoogle: () => Promise<{ success: boolean; error?: string }>;
  createStaffUser: (input: Omit<StaffAccount, 'id' | 'createdAt'>) => { success: boolean; error?: string };
  listOrgStaff: (orgId: string) => StaffAccount[];
  logout: () => Promise<void>;
  logoutWithConfirmation: () => Promise<void>;
  openLogoutModal: () => void;
  closeLogoutModal: () => void;
}

const ORG_STAFF_KEY = 'martpos_org_staff_accounts';

function getStoredStaff(): StaffAccount[] {
  try {
    const raw = localStorage.getItem(ORG_STAFF_KEY);
    return raw ? (JSON.parse(raw) as StaffAccount[]) : [];
  } catch {
    return [];
  }
}

function saveStoredStaff(list: StaffAccount[]): void {
  localStorage.setItem(ORG_STAFF_KEY, JSON.stringify(list));
}

function makeTrialDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return d.toISOString();
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  currentUser: null,
  token: localStorage.getItem('martpos_token'),
  isAuthenticated: false,
  isInitializing: true,
  isLoading: false,
  isLogoutModalOpen: false,

  can: () => true,
  canAccessModule: (moduleId?: string) => {
    const u = get().currentUser;
    if (!u || !moduleId) return false;
    if (u.role === 'admin') return true;
    const hasWildcardOnly =
      Array.isArray(u.allowed_modules) &&
      u.allowed_modules.length === 1 &&
      u.allowed_modules[0] === '*';
    if (Array.isArray(u.allowed_modules) && !hasWildcardOnly) {
      return u.allowed_modules.filter((m) => m !== '*').includes(moduleId);
    }
    if (u.role === 'store_manager') return !['users', 'audit-logs', 'settings'].includes(moduleId);
    if (u.role === 'finance') return ['dashboard', 'inventory', 'expenses', 'cash', 'reports', 'notifications'].includes(moduleId);
    return ['dashboard', 'pos', 'products', 'inventory', 'customers', 'returns', 'cash', 'notifications'].includes(moduleId);
  },

  applyLivePermissions: (updates) => {
    const current = get().currentUser;
    if (!current || current.role === 'admin') return;
    if (updates.is_active === false) {
      void get().logout();
      return;
    }
    const nextUser: WebUser = {
      ...current,
      allowed_modules: Array.isArray(updates.allowed_modules) ? updates.allowed_modules : current.allowed_modules,
      role: updates.role ?? current.role,
      assigned_counter: updates.assigned_counter ?? current.assigned_counter,
    };
    try {
      localStorage.setItem('martpos_user', JSON.stringify(nextUser));
    } catch {
      // ignore
    }
    set({ user: nextUser, currentUser: nextUser });
  },

  openLogoutModal: () => set({ isLogoutModalOpen: true }),
  closeLogoutModal: () => set({ isLogoutModalOpen: false }),
  logoutWithConfirmation: async () => get().openLogoutModal(),

  initAuth: async () => {
    set({ isInitializing: true });
    const storedToken = localStorage.getItem('martpos_token');
    const storedUserRaw = localStorage.getItem('martpos_user');

    if (storedToken && storedUserRaw) {
      try {
        const cachedUser = JSON.parse(storedUserRaw) as WebUser;
        set({ user: cachedUser, currentUser: cachedUser, isAuthenticated: true, token: storedToken, isInitializing: false });
        return;
      } catch {
        localStorage.removeItem('martpos_token');
        localStorage.removeItem('martpos_user');
      }
    }

    const sb = getSupabase();
    if (sb) {
      try {
        const { data: sessionData } = await sb.auth.getSession();
        if (sessionData.session) {
          const sbUser = sessionData.session.user;
          const { data: orgData } = await sb
            .from('organizations')
            .select('id, name')
            .eq('owner_id', sbUser.id)
            .maybeSingle();

          const fullName = (sbUser.user_metadata?.full_name as string | undefined) ?? sbUser.email?.split('@')[0] ?? 'Owner';
          const webUser: WebUser = {
            id: sbUser.id,
            supabaseId: sbUser.id,
            username: sbUser.email ?? 'owner',
            fullName,
            full_name: fullName,
            storeName: (orgData?.name as string | undefined) ?? 'Organization',
            role: 'admin',
            orgId: (orgData?.id as string | undefined) ?? `org_${sbUser.id.slice(0, 8)}`,
            plan: 'single',
            maxCounters: 1,
            trialEndsAt: makeTrialDate(),
          };
          localStorage.setItem('martpos_user', JSON.stringify(webUser));
          localStorage.setItem('martpos_token', sessionData.session.access_token);
          set({ user: webUser, currentUser: webUser, token: sessionData.session.access_token, isAuthenticated: true, isInitializing: false });
          return;
        }
      } catch {
        // ignore
      }
    }

    set({ isAuthenticated: false, user: null, currentUser: null, token: null, isInitializing: false });
  },

  sendOtp: async (target, channel) => {
    const cleanTarget = target.trim().toLowerCase();
    if (!cleanTarget) return { success: false, error: 'Please enter a valid email or phone number.' };

    // 1. Real Email OTP via Supabase Auth (Free, works directly from Web & Desktop)
    const sb = getSupabase();
    if (channel === 'email' && sb && isSupabaseConfigured) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTarget)) {
        return { success: false, error: 'Please enter a valid, active email address.' };
      }
      try {
        // Enforce one organization per email address
        const { data: existingOrg } = await sb
          .from('organizations')
          .select('id')
          .ilike('owner_email', cleanTarget)
          .limit(1)
          .maybeSingle();
        if (existingOrg) {
          return {
            success: false,
            error: 'This email is already registered with an organization. Each email can only register once.',
          };
        }

        const redirectUrl = typeof window !== 'undefined' ? window.location.origin : undefined;
        const { error } = await sb.auth.signInWithOtp({
          email: cleanTarget,
          options: {
            shouldCreateUser: true,
            emailRedirectTo: redirectUrl,
          },
        });
        if (!error) {
          return { success: true };
        }
        return { success: false, error: error.message };
      } catch (err) {
        return {
          success: false,
          error: err instanceof Error ? err.message : 'Failed to send OTP email.',
        };
      }
    }

    // 2. Phone / Backend API OTP (if configured)
    const apiBase = (ENV_CONFIG.apiUrl || '').trim();
    if (apiBase) {
      try {
        const res = await fetch(`${apiBase}/api/v1/auth/send-otp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ target: cleanTarget, channel }),
        });
        if (res.ok) {
          return { success: true };
        }
      } catch {
        // Backend offline
      }
    }

    return {
      success: false,
      error:
        channel === 'phone'
          ? 'SMS OTP requires an SMS gateway (Twilio/Vonage). Please use "Verify via Email" to receive a real 6-digit OTP in your inbox.'
          : 'Unable to send email OTP right now. Please check your connection and try again.',
    };
  },

  verifyOtp: async (target, code) => {
    const cleanTarget = target.trim().toLowerCase();
    const cleanCode = code.trim();
    if (cleanCode.length !== 6) {
      return { success: false, error: 'Please enter the 6-digit verification code.' };
    }

    // 1. Verify real 6-digit Email OTP against Supabase Auth
    const sb = getSupabase();
    if (cleanTarget.includes('@') && sb && isSupabaseConfigured) {
      try {
        const { data, error } = await sb.auth.verifyOtp({
          email: cleanTarget,
          token: cleanCode,
          type: 'email',
        });
        if (error) {
          return { success: false, error: error.message };
        }
        if (data.session || data.user) {
          return { success: true };
        }
      } catch (err) {
        return {
          success: false,
          error: err instanceof Error ? err.message : 'OTP verification failed.',
        };
      }
    }

    // 2. Backend API OTP verification (if configured)
    const apiBase = (ENV_CONFIG.apiUrl || '').trim();
    if (apiBase) {
      try {
        const res = await fetch(`${apiBase}/api/v1/auth/verify-otp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ target: cleanTarget, code: cleanCode }),
        });
        if (res.ok) {
          return { success: true };
        }
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        if (errJson.error) return { success: false, error: errJson.error };
      } catch {
        // ignore
      }
    }

    return { success: false, error: 'Invalid verification code. Please check and try again.' };
  },

  register: async (input) => {
    const cleanEmail = input.email.trim().toLowerCase();
    const cleanStore = input.storeName.trim();
    const cleanName = input.fullName.trim();

    if (!cleanEmail || !cleanStore || !cleanName || input.password.length < 6) {
      return { success: false, error: 'All organization fields and a 6+ character password are required.' };
    }

    let orgId = `org_${cleanStore.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now().toString().slice(-4)}`;
    let token = `zent_org_${Date.now()}`;

    // 1. Register via Unified Backend Server + Supabase (if backend URL configured)
    const apiBase = (ENV_CONFIG.apiUrl || '').trim();
    if (apiBase) {
      try {
        const res = await fetch(`${apiBase}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: cleanName,
          storeName: cleanStore,
          email: cleanEmail,
          phone: input.phone,
          password: input.password,
          plan: input.plan,
          billingCycle: input.billingCycle,
          maxCounters: input.maxCounters,
          paymentProvider: input.paymentProvider,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { data?: { token?: string; user?: { orgId?: string } } };
        if (json.data?.user?.orgId) orgId = json.data.user.orgId;
        if (json.data?.token) token = json.data.token;
      }
    } catch {
      // Fallback to direct Supabase or local tenant creation
    }
    }

    // 2. Persist Organization, Subscription, Counter, Staff & Audit in Supabase
    const sb = getSupabase();
    if (sb && isSupabaseConfigured) {
      try {
        let ownerUid: string | null = null;
        const { data: userRes } = await sb.auth.getUser();
        if (userRes.user) {
          ownerUid = userRes.user.id;
          await sb.auth.updateUser({
            password: input.password,
            data: { full_name: cleanName, store_name: cleanStore },
          });
        } else {
          const redirectUrl = typeof window !== 'undefined' ? window.location.origin : undefined;
          const { data: signUpData } = await sb.auth.signUp({
            email: cleanEmail,
            password: input.password,
            options: {
              data: { full_name: cleanName, store_name: cleanStore },
              emailRedirectTo: redirectUrl,
            },
          });
          ownerUid = signUpData.user?.id ?? null;
        }

        const { data: orgRow } = await sb
          .from('organizations')
          .insert({
            name: cleanStore,
            owner_id: ownerUid,
            owner_email: cleanEmail,
            contact_phone: input.phone ?? null,
            status: 'ACTIVE',
          })
          .select('id')
          .maybeSingle();

        if (orgRow?.id) {
          orgId = orgRow.id as string;
          const isPaidPlan = input.plan !== 'free_trial';
          const durationDays = isPaidPlan ? (input.billingCycle === 'yearly' ? 365 : 30) : 7;
          const effectiveEnd = new Date(Date.now() + durationDays * 86400000).toISOString();
          let issuedLicenseKey: string | null = null;
          if (isPaidPlan && input.paymentRef) {
            try {
              const signResp = await fetch('/api/license-ops', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'sign',
                  paymentRef: input.paymentRef,
                  payload: {
                    orgId,
                    org: cleanStore,
                    plan: input.plan,
                    maxCounters: input.maxCounters,
                    expiresAt: effectiveEnd,
                  },
                }),
              });
              const signJson = (await signResp.json()) as { licenseKey?: string };
              issuedLicenseKey = signJson.licenseKey || null;
            } catch {
              issuedLicenseKey = null;
            }
            if (issuedLicenseKey) {
              try {
                localStorage.setItem(`martpos_license_key_${orgId}`, issuedLicenseKey);
                localStorage.setItem(
                  `martpos_license_meta_${orgId}`,
                  JSON.stringify({
                    plan: input.plan,
                    maxCounters: input.maxCounters,
                    expiresAt: effectiveEnd,
                    activatedAt: new Date().toISOString(),
                  }),
                );
              } catch {
                // ignore
              }
            }
          }
          await Promise.all([
            sb.from('subscriptions').insert({
              org_id: orgId,
              user_id: ownerUid,
              system_slug: 'mart_pos',
              plan: input.plan,
              billing_cycle: input.billingCycle,
              status: 'active',
              license_key: issuedLicenseKey,
              expires_at: effectiveEnd,
              trial_ends_at: effectiveEnd,
              max_counters: input.maxCounters,
            }),
            sb.from('counters').upsert(
              {
                org_id: orgId,
                counter_code: 'counter-1',
                counter_name: 'Counter 1 (Main)',
                counter_type: input.plan === 'offline_single' ? 'desktop' : 'web',
                is_active: true,
              },
              { onConflict: 'org_id,counter_code' },
            ),
            ...(isPaidPlan && input.paymentRef
              ? [
                  sb.from('audit_logs').insert({
                    org_id: orgId,
                    org_name: cleanStore,
                    actor: cleanEmail,
                    actor_role: 'admin',
                    action: 'PAYMENT_TRANSACTION',
                    details: JSON.stringify({
                      tid: input.paymentRef,
                      provider: input.paymentProvider,
                      expectedAmountPkr: (() => {
                        const p = SUBSCRIPTION_PLANS.find((pl) => pl.id === input.plan);
                        return p ? (input.billingCycle === 'yearly' ? p.yearlyPkr : p.monthlyPkr) : 0;
                      })(),
                      plan: input.plan,
                      billingCycle: input.billingCycle,
                      autoRenew: Boolean(input.autoRenew),
                      status:
                        input.paymentProvider === 'apple_pay' || input.paymentProvider === 'stripe'
                          ? 'AUTO_AUTHORIZED'
                          : 'PENDING_VERIFICATION',
                    }),
                    client_type: 'web',
                  }),
                ]
              : []),
            ...(isPaidPlan
              ? [
                  sb.from('audit_logs').insert({
                    org_id: orgId,
                    org_name: cleanStore,
                    actor: cleanEmail,
                    actor_role: 'admin',
                    action: 'AUTO_RENEW_CONFIG',
                    details: JSON.stringify({
                      enabled: Boolean(input.autoRenew),
                      provider: input.paymentProvider,
                      plan: input.plan,
                      billingCycle: input.billingCycle,
                    }),
                    client_type: 'web',
                  }),
                ]
              : []),
          ]);
          try {
            localStorage.setItem(
              `martpos_autorenew_${orgId}`,
              JSON.stringify({
                enabled: Boolean(input.autoRenew),
                provider: input.paymentProvider,
                plan: input.plan,
                billingCycle: input.billingCycle,
              }),
            );
          } catch {
            // ignore
          }
        }
      } catch {
        // Continue cleanly
      }
    }

    // Save the primary Admin staff credential so they can log in via Role Login anytime
    const staff = getStoredStaff();
    if (!staff.some((s) => s.orgName.toLowerCase() === cleanStore.toLowerCase() && s.username.toLowerCase() === cleanEmail)) {
      staff.push({
        id: `stf_${Date.now()}`,
        orgId,
        orgName: cleanStore,
        username: cleanEmail,
        fullName: cleanName,
        password: input.password,
        role: 'admin',
        createdAt: new Date().toISOString(),
      });
      saveStoredStaff(staff);
    }

    const webUser: WebUser = {
      id: `usr_${Date.now()}`,
      orgId,
      username: cleanEmail,
      fullName: cleanName,
      full_name: cleanName,
      storeName: cleanStore,
      role: 'admin',
      plan: input.plan,
      billingCycle: input.billingCycle,
      maxCounters: input.maxCounters,
      paymentProvider: input.paymentProvider,
      trialEndsAt:
        input.plan !== 'free_trial'
          ? new Date(Date.now() + (input.billingCycle === 'yearly' ? 365 : 30) * 86400000).toISOString()
          : makeTrialDate(),
    };

    localStorage.setItem('martpos_token', token);
    localStorage.setItem('martpos_user', JSON.stringify(webUser));
    set({ user: webUser, currentUser: webUser, token, isAuthenticated: true });

    // Best-effort sync org_staff & audit_logs to Supabase for Master Admin visibility
    if (sb && isSupabaseConfigured) {
      void Promise.all([
        sb.from('org_staff').upsert(
          { org_id: orgId, username: cleanEmail, full_name: cleanName, role: 'admin', is_active: true, last_login_at: new Date().toISOString() },
          { onConflict: 'org_id,username' },
        ),
        sb.from('audit_logs').insert({
          org_id: orgId,
          org_name: cleanStore,
          actor: cleanEmail,
          actor_role: 'admin',
          action: 'ORG_REGISTERED',
          details: `Plan=${input.plan}, Counters=${input.maxCounters}, Payment=${input.paymentProvider}`,
          client_type: 'web',
        }),
      ]);
    }

    return { success: true };
  },

  loginWithRole: async ({ orgName, username, password, role }) => {
    const cleanOrg = orgName.trim();
    const cleanUser = username.trim().toLowerCase();

    if (!cleanOrg) {
      return { success: false, error: 'Please enter your Organization Name.' };
    }
    if (!cleanUser || !password) {
      return { success: false, error: 'Please enter both username and password.' };
    }

    const rateKey = `${cleanOrg.toLowerCase()}::${cleanUser}`;
    const rateErr = checkRateLimit(rateKey);
    if (rateErr) {
      return { success: false, error: rateErr };
    }

    // 1. Check org-scoped staff accounts (local cache + live Supabase org_staff sync)
    const staff = getStoredStaff();
    let userInOrg = staff.find(
      (s) =>
        s.orgName.toLowerCase() === cleanOrg.toLowerCase() &&
        s.username.toLowerCase() === cleanUser,
    );

    const sbLogin = getSupabase();
    let resolvedOrgSub: {
      plan?: string;
      max_counters?: number;
      license_key?: string | null;
      trial_ends_at?: string | null;
      expires_at?: string | null;
    } | null = null;

    if (sbLogin && isSupabaseConfigured) {
      try {
        const { data: orgRow } = await sbLogin
          .from('organizations')
          .select('id, name, owner_email, status')
          .ilike('name', cleanOrg)
          .limit(1)
          .maybeSingle();

        if (orgRow?.id) {
          if (orgRow.status === 'SUSPENDED') {
            return { success: false, error: 'Your organization has been suspended by Zenthropic Master Admin.' };
          }
          const [{ data: subRow }, { data: remoteStaff }] = await Promise.all([
            sbLogin
              .from('subscriptions')
              .select('plan, max_counters, status, license_key, trial_ends_at, expires_at')
              .eq('org_id', orgRow.id)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle(),
            sbLogin
              .from('org_staff')
              .select('id, username, full_name, role, passcode, allowed_modules, assigned_counter, is_active, created_at')
              .eq('org_id', orgRow.id)
              .ilike('username', cleanUser)
              .limit(1)
              .maybeSingle(),
          ]);

          if (subRow) {
            resolvedOrgSub = subRow;
            try {
              if (subRow.license_key && subRow.status === 'active') {
                localStorage.setItem(`martpos_license_key_${orgRow.id}`, String(subRow.license_key));
              } else if (!subRow.license_key) {
                localStorage.removeItem(`martpos_license_key_${orgRow.id}`);
              }
            } catch {
              // ignore
            }
          }

          if (remoteStaff) {
            if (remoteStaff.is_active === false) {
              return { success: false, error: 'This staff account is deactivated. Contact your store administrator.' };
            }
            const normalizeStaffRole = (r: string | null | undefined): StaffRole => {
              const v = (r || 'cashier').toLowerCase();
              if (v === 'manager') return 'store_manager';
              if (v === 'admin' || v === 'store_manager' || v === 'cashier' || v === 'finance') return v;
              return 'cashier';
            };
            const syncedAccount: StaffAccount = {
              id: (remoteStaff.id as string) || userInOrg?.id || `stf_${Date.now()}`,
              orgId: orgRow.id as string,
              orgName: (orgRow.name as string) || cleanOrg,
              username: (remoteStaff.username as string) || cleanUser,
              fullName: (remoteStaff.full_name as string) || userInOrg?.fullName || cleanUser,
              password: (remoteStaff.passcode as string) || userInOrg?.password || '',
              role: normalizeStaffRole(remoteStaff.role as string) || userInOrg?.role || 'cashier',
              allowed_modules: Array.isArray(remoteStaff.allowed_modules)
                ? (remoteStaff.allowed_modules as string[])
                : userInOrg?.allowed_modules,
              assigned_counter:
                typeof remoteStaff.assigned_counter === 'string'
                  ? remoteStaff.assigned_counter
                  : userInOrg?.assigned_counter,
              createdAt: (remoteStaff.created_at as string) || userInOrg?.createdAt || new Date().toISOString(),
            };
            if (!remoteStaff.passcode && userInOrg?.password) {
              syncedAccount.password = userInOrg.password;
            }
            userInOrg = syncedAccount;

            const updatedStaff = staff.filter(
              (s) =>
                !(
                  (s.orgId === syncedAccount.orgId || s.orgName.toLowerCase() === syncedAccount.orgName.toLowerCase()) &&
                  s.username.toLowerCase() === cleanUser
                ),
            );
            updatedStaff.push(syncedAccount);
            saveStoredStaff(updatedStaff);
          }
        }
      } catch {
        // Offline fallback to local cache
      }
    }

    if (userInOrg) {
      const passOk = await verifyStaffPassword(password, userInOrg.password);
      if (!passOk) {
        recordFailedAttempt(rateKey);
        return { success: false, error: 'Incorrect password. Please try again.' };
      }
      if (userInOrg.role !== role) {
        recordFailedAttempt(rateKey);
        return {
          success: false,
          error: `Role mismatch: this account is registered as "${userInOrg.role}", not "${role}". Please select the correct role.`,
        };
      }
      clearFailedAttempts(rateKey);

      // Transparently upgrade legacy plaintext passcodes to PBKDF2-SHA256 hash
      if (!userInOrg.password.startsWith('pbkdf2_sha256$')) {
        try {
          const hashed = await hashStaffPassword(password);
          const allStaff = getStoredStaff().map((s) =>
            s.orgId === userInOrg!.orgId && s.username.toLowerCase() === cleanUser
              ? { ...s, password: hashed }
              : s,
          );
          saveStoredStaff(allStaff);
          if (sbLogin && isSupabaseConfigured) {
            void sbLogin
              .from('org_staff')
              .update({ passcode: hashed, updated_at: new Date().toISOString() })
              .eq('org_id', userInOrg.orgId)
              .eq('username', cleanUser);
          }
        } catch {
          // non-blocking
        }
      }
      const latestModules = userInOrg.allowed_modules;
      const latestCounter = userInOrg.assigned_counter;

      // Package-aware concurrent session lock (blocks same user at 2 places AND enforces org counter limit)
      const lockRes = await claimOrgSession({
        orgId: userInOrg.orgId,
        username: userInOrg.username,
        role: userInOrg.role,
        counterCode: latestCounter || 'counter-1',
        maxCounters: resolvedOrgSub?.max_counters,
      });
      if (!lockRes.allowed) {
        return { success: false, error: lockRes.error || 'Concurrent session limit reached for your plan.' };
      }

      const webUser: WebUser = {
        id: userInOrg.id,
        orgId: userInOrg.orgId,
        username: userInOrg.username,
        fullName: userInOrg.fullName,
        full_name: userInOrg.fullName,
        storeName: userInOrg.orgName,
        role: userInOrg.role,
        plan: resolvedOrgSub?.plan as WebUser['plan'] | undefined,
        maxCounters: resolvedOrgSub?.max_counters,
        trialEndsAt: (resolvedOrgSub?.expires_at || resolvedOrgSub?.trial_ends_at) ?? undefined,
        allowed_modules: latestModules,
        assigned_counter: latestCounter,
      };
      const token = `zent_role_${Date.now()}`;
      localStorage.setItem('martpos_token', token);
      localStorage.setItem('martpos_user', JSON.stringify(webUser));
      await hydrateOrgSnapshotFromCloud(userInOrg.orgId);
      set({ user: webUser, currentUser: webUser, token, isAuthenticated: true });

      if (sbLogin && isSupabaseConfigured) {
        void sbLogin.from('audit_logs').insert({
          org_id: userInOrg.orgId,
          org_name: userInOrg.orgName,
          actor: userInOrg.username,
          actor_role: userInOrg.role,
          action: 'USER_LOGIN',
          details: `Role=${userInOrg.role} logged in`,
          client_type: 'web',
        });
      }

      return { success: true };
    }

    // 2. Try Supabase Auth ONLY when Admin is logging in with email
    const sb = getSupabase();
    if (sb && role === 'admin' && cleanUser.includes('@')) {
      try {
        const { data, error } = await sb.auth.signInWithPassword({ email: cleanUser, password });
        if (error || !data.user || !data.session) {
          return { success: false, error: 'Invalid username or password.' };
        }
        if (role !== 'admin') {
          await sb.auth.signOut();
          return { success: false, error: 'Please select your correct role.' };
        }

        const { data: orgRow } = await sb
          .from('organizations')
          .select('id, name, owner_id, owner_email')
          .ilike('name', cleanOrg)
          .maybeSingle();

        const emailMatches = (orgRow?.owner_email as string | undefined)?.toLowerCase() === cleanUser;
        const ownerMatches = orgRow?.owner_id === data.user.id;
        if (!orgRow || (!emailMatches && !ownerMatches)) {
          await sb.auth.signOut();
          return { success: false, error: 'Invalid organization name for this account.' };
        }

        const { data: subRow } = await sb
          .from('subscriptions')
          .select('plan, max_counters, status, license_key, trial_ends_at, expires_at')
          .eq('org_id', orgRow.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (subRow) {
          try {
            if (subRow.license_key && subRow.status === 'active') {
              localStorage.setItem(`martpos_license_key_${orgRow.id}`, String(subRow.license_key));
            } else if (!subRow.license_key) {
              localStorage.removeItem(`martpos_license_key_${orgRow.id}`);
            }
          } catch {
            // ignore
          }
        }

        const lockRes = await claimOrgSession({
          orgId: orgRow.id as string,
          username: cleanUser,
          role: 'admin',
          maxCounters: subRow?.max_counters,
        });
        if (!lockRes.allowed) {
          await sb.auth.signOut();
          return { success: false, error: lockRes.error || 'Concurrent session limit reached for your plan.' };
        }

        const fullName = (data.user.user_metadata?.full_name as string | undefined) ?? cleanUser;
        const webUser: WebUser = {
          id: data.user.id,
          supabaseId: data.user.id,
          orgId: orgRow.id as string,
          username: cleanUser,
          fullName,
          full_name: fullName,
          storeName: orgRow.name as string,
          role: 'admin',
          plan: subRow?.plan as WebUser['plan'] | undefined,
          maxCounters: subRow?.max_counters,
          trialEndsAt: (subRow?.expires_at || subRow?.trial_ends_at) ?? undefined,
        };
        localStorage.setItem('martpos_token', data.session.access_token);
        localStorage.setItem('martpos_user', JSON.stringify(webUser));
        await hydrateOrgSnapshotFromCloud(orgRow.id as string);
        set({ user: webUser, currentUser: webUser, token: data.session.access_token, isAuthenticated: true });
        return { success: true };
      } catch {
        // continue
      }
    }

    if (staff.some((s) => s.username.toLowerCase() === cleanUser)) {
      return { success: false, error: 'Invalid organization name. Please check your store name.' };
    }

    return {
      success: false,
      error: 'Invalid username or password. Please verify your credentials.',
    };
  },

  loginWithGoogle: async () => {
    const sb = getSupabase();
    if (sb && isSupabaseConfigured) {
      const { error } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin + window.location.pathname },
      });
      if (!error) return { success: true };
    }
    return {
      success: false,
      error: 'Google OAuth requires configuring Google Client ID in Supabase Authentication Providers. Please register your organization with Email & OTP.',
    };
  },

  createStaffUser: (input) => {
    const staff = getStoredStaff();
    const exists = staff.some(
      (s) => s.orgId === input.orgId && s.username.toLowerCase() === input.username.trim().toLowerCase(),
    );
    if (exists) {
      return { success: false, error: 'A user with this username already exists in your organization.' };
    }
    staff.push({
      ...input,
      username: input.username.trim().toLowerCase(),
      id: `stf_${Date.now()}`,
      createdAt: new Date().toISOString(),
    });
    saveStoredStaff(staff);
    return { success: true };
  },

  listOrgStaff: (orgId) => {
    return getStoredStaff().filter((s) => s.orgId === orgId);
  },

  logout: async () => {
    await releaseOrgSession();
    const sb = getSupabase();
    if (sb) {
      try {
        await sb.auth.signOut();
      } catch {
        // ignore
      }
    }
    localStorage.removeItem('martpos_token');
    localStorage.removeItem('martpos_user');
    set({ user: null, currentUser: null, token: null, isAuthenticated: false });
  },
}));
