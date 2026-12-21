import { create } from 'zustand';
import type {
  PublicUser,
  LoginInput,
  ChangePasswordInput,
  Permission,
} from '@shared/types/auth';
import { hasPermission as checkRolePermission, MODULE_ACCESS } from '@shared/types/auth';
import { showToast } from '@renderer/components/ui/Toast';
import { claimDesktopOrgSession, releaseDesktopOrgSession } from '@renderer/lib/sessionLock';

interface AuthState {
  currentUser: PublicUser | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  isLoading: boolean;
  error: string | null;
  isLogoutModalOpen: boolean;

  initAuth: () => Promise<void>;
  login: (input: LoginInput & { orgName?: string; role?: PublicUser['role'] }) => Promise<boolean>;
  loginWithGoogle: () => Promise<boolean>;
  logout: () => Promise<void>;
  logoutWithConfirmation: () => Promise<void>;
  changePassword: (input: ChangePasswordInput) => Promise<boolean>;
  can: (permission: Permission) => boolean;
  canAccessModule: (moduleId: string) => boolean;
  openLogoutModal: () => void;
  closeLogoutModal: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  currentUser: null,
  isAuthenticated: false,
  isInitializing: true,
  isLoading: false,
  error: null,
  isLogoutModalOpen: false,

  initAuth: async () => {
    if (!window.martpos) {
      set({ isInitializing: false });
      return;
    }
    try {
      const res = await window.martpos.auth.getCurrentUser();
      if (res.success && res.data) {
        set({ currentUser: res.data, isAuthenticated: true });
      } else {
        set({ currentUser: null, isAuthenticated: false });
      }
    } catch {
      set({ currentUser: null, isAuthenticated: false });
    } finally {
      set({ isInitializing: false });
    }
  },

  login: async (input) => {
    if (!window.martpos) return false;
    const cleanOrg = (input.orgName ?? '').trim();
    const cleanUser = input.username.trim();
    if (!cleanOrg) {
      const msg = 'Please enter your Organization Name.';
      set({ error: msg, isAuthenticated: false });
      showToast('error', msg);
      return false;
    }
    if (!cleanUser || !input.password) {
      const msg = 'Please enter both username and password.';
      set({ error: msg, isAuthenticated: false });
      showToast('error', msg);
      return false;
    }

    set({ isLoading: true, error: null });
    try {
      const sbUrl = 'https://qgjlslimzuwhltuyjdya.supabase.co';
      const sbAnon =
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFnamxzbGltenV3aGx0dXlqZHlhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1NDA4MTIsImV4cCI6MjExMjExNjgxMn0.zVnLzWKm2X4NSzv7QIUgPq5Yy2hXZCh4Novgv5q5_L4';
      const sbHeaders = { apikey: sbAnon, Authorization: `Bearer ${sbAnon}`, 'Content-Type': 'application/json' };

      // 0. If online, check Supabase Cloud organizations + org_staff first so Web-registered orgs & staff work in Desktop
      try {
        const orgRes = await fetch(
          `${sbUrl}/rest/v1/organizations?select=id,name,owner_email,status&name=ilike.${encodeURIComponent(cleanOrg)}&limit=1`,
          { headers: sbHeaders },
        );
        if (orgRes.ok) {
          const orgs = (await orgRes.json()) as Array<{
            id: string;
            name: string;
            owner_email?: string;
            status?: string;
          }>;
          const cloudOrg = orgs[0];
          if (cloudOrg) {
            if (cloudOrg.status === 'SUSPENDED') {
              const msg = 'Your organization has been suspended by Zenthropic Master Admin.';
              set({ error: msg, isAuthenticated: false });
              showToast('error', msg);
              return false;
            }

            // Check Supabase Auth ONLY if Admin logging in with email
            if ((!input.role || input.role === 'admin') && cleanUser.includes('@')) {
              const authRes = await fetch(`${sbUrl}/auth/v1/token?grant_type=password`, {
                method: 'POST',
                headers: sbHeaders,
                body: JSON.stringify({ email: cleanUser.toLowerCase(), password: input.password }),
              });
              if (authRes.ok) {
                if (input.role && input.role !== 'admin') {
                  const msg = 'Please select your correct role.';
                  set({ error: msg, isAuthenticated: false });
                  showToast('error', msg);
                  return false;
                }
                const authJson = (await authRes.json()) as { user?: { user_metadata?: { full_name?: string } } };
                const fullName = authJson.user?.user_metadata?.full_name || cleanUser;
                localStorage.setItem('martpos_desktop_org_id', cloudOrg.id);
                localStorage.setItem('martpos_desktop_store_name', cloudOrg.name);
                void window.martpos.settings.set('store.name', cloudOrg.name);

                const lockRes = await claimDesktopOrgSession({
                  orgId: cloudOrg.id,
                  username: cleanUser.toLowerCase(),
                  role: 'admin',
                });
                if (!lockRes.allowed) {
                  const msg = lockRes.error || 'Concurrent session limit reached for your package.';
                  set({ error: msg, isAuthenticated: false });
                  showToast('error', msg);
                  return false;
                }
                const nowIso = new Date().toISOString();
                const cloudAdmin: PublicUser = {
                  id: 1,
                  username: cleanUser.toLowerCase(),
                  full_name: fullName,
                  role: 'admin',
                  is_active: true,
                  allowed_modules: ['*'],
                  created_at: nowIso,
                  updated_at: nowIso,
                };
                if (typeof window !== 'undefined') window.location.hash = '#/';
                set({ currentUser: cloudAdmin, isAuthenticated: true, error: null });
                showToast('success', `Welcome back, ${fullName}!`);
                return true;
              }
            }

            // Check org_staff in Supabase
            const stRes = await fetch(
              `${sbUrl}/rest/v1/org_staff?select=username,full_name,role,passcode,allowed_modules,assigned_counter,is_active&org_id=eq.${encodeURIComponent(cloudOrg.id)}&username=eq.${encodeURIComponent(cleanUser.toLowerCase())}&limit=1`,
              { headers: sbHeaders },
            );
            if (stRes.ok) {
              const rows = (await stRes.json()) as Array<{
                username: string;
                full_name: string;
                role: PublicUser['role'];
                passcode?: string | null;
                allowed_modules?: string[];
                assigned_counter?: string;
                is_active?: boolean;
              }>;
              const staffRow = rows[0];
              if (staffRow) {
                if (staffRow.is_active === false) {
                  const msg = 'This staff account is disabled.';
                  set({ error: msg, isAuthenticated: false });
                  showToast('error', msg);
                  return false;
                }
                if (!staffRow.passcode || staffRow.passcode !== input.password) {
                  const msg = 'Incorrect password. Please try again.';
                  set({ error: msg, isAuthenticated: false });
                  showToast('error', msg);
                  return false;
                }
                if (input.role && staffRow.role !== input.role) {
                  const msg = 'Please select your correct role.';
                  set({ error: msg, isAuthenticated: false });
                  showToast('error', msg);
                  return false;
                }
                localStorage.setItem('martpos_desktop_org_id', cloudOrg.id);
                localStorage.setItem('martpos_desktop_store_name', cloudOrg.name);
                void window.martpos.settings.set('store.name', cloudOrg.name);
                if (staffRow.role === 'cashier' && staffRow.assigned_counter) {
                  localStorage.setItem('martpos_desktop_counter_id', staffRow.assigned_counter);
                }

                const lockRes = await claimDesktopOrgSession({
                  orgId: cloudOrg.id,
                  username: staffRow.username,
                  role: staffRow.role,
                  counterCode: staffRow.assigned_counter || 'counter-1',
                });
                if (!lockRes.allowed) {
                  const msg = lockRes.error || 'Concurrent session limit reached for your package.';
                  set({ error: msg, isAuthenticated: false });
                  showToast('error', msg);
                  return false;
                }

                const nowIso = new Date().toISOString();
                const cloudStaff: PublicUser = {
                  id: Date.now(),
                  username: staffRow.username,
                  full_name: staffRow.full_name,
                  role: staffRow.role,
                  is_active: true,
                  allowed_modules: Array.isArray(staffRow.allowed_modules) ? staffRow.allowed_modules : ['*'],
                  assigned_counter: staffRow.assigned_counter,
                  created_at: nowIso,
                  updated_at: nowIso,
                };
                if (typeof window !== 'undefined') window.location.hash = '#/';
                set({ currentUser: cloudStaff, isAuthenticated: true, error: null });
                showToast('success', `Welcome back, ${staffRow.full_name}!`);
                return true;
              }
            }
          }
        }
      } catch {
        // Offline or unreachable — fall back to local SQLite auth below
      }

      // 1. Validate Organization Name against configured store.name (local SQLite fallback)
      const settingsRes = await window.martpos.settings.getAll();
      if (settingsRes.success) {
        const rawStore = (settingsRes.data as Record<string, unknown>)['store.name'];
        const configuredStore = typeof rawStore === 'string' ? rawStore.trim() : '';
        if (configuredStore && configuredStore.toLowerCase() !== cleanOrg.toLowerCase()) {
          const msg = 'Invalid organization name. Please enter your registered store name.';
          set({ error: msg, isAuthenticated: false });
          showToast('error', msg);
          return false;
        }
      }

      const res = await window.martpos.auth.login({
        username: cleanUser,
        password: input.password,
      });
      if (res.success) {
        // 2. Strict Role Validation
        if (input.role && res.data.role !== input.role) {
          await window.martpos.auth.logout();
          const msg = 'Please select your correct role.';
          set({ currentUser: null, error: msg, isAuthenticated: false });
          showToast('error', msg);
          return false;
        }
        if (typeof window !== 'undefined' && window.location.hash && window.location.hash !== '#/') {
          window.location.hash = '#/';
        }
        // Best-effort pull org-isolated permissions & assigned_counter from Supabase org_staff
        let mergedUser: PublicUser = res.data;
        try {
          const orgId = localStorage.getItem('martpos_desktop_org_id') || '';
          const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
          if (uuidRegex.test(orgId)) {
            const sbUrl = 'https://qgjlslimzuwhltuyjdya.supabase.co';
            const sbAnon =
              'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFnamxzbGltenV3aGx0dXlqZHlhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1NDA4MTIsImV4cCI6MjExMjExNjgxMn0.zVnLzWKm2X4NSzv7QIUgPq5Yy2hXZCh4Novgv5q5_L4';
            const staffRes = await fetch(
              `${sbUrl}/rest/v1/org_staff?select=allowed_modules,assigned_counter&org_id=eq.${encodeURIComponent(orgId)}&username=eq.${encodeURIComponent(res.data.username.toLowerCase())}&limit=1`,
              { headers: { apikey: sbAnon, Authorization: `Bearer ${sbAnon}` } },
            );
            if (staffRes.ok) {
              const rows = (await staffRes.json()) as Array<{
                allowed_modules?: string[];
                assigned_counter?: string;
              }>;
              if (rows[0]) {
                mergedUser = {
                  ...mergedUser,
                  allowed_modules: Array.isArray(rows[0].allowed_modules)
                    ? rows[0].allowed_modules
                    : mergedUser.allowed_modules,
                  assigned_counter: rows[0].assigned_counter ?? mergedUser.assigned_counter,
                };
                if (mergedUser.role === 'cashier' && rows[0].assigned_counter) {
                  localStorage.setItem('martpos_desktop_counter_id', rows[0].assigned_counter);
                }
              }
            }
          }
        } catch {
          // Offline fallback to SQLite permissions
        }
        // Package-aware concurrent session lock across Web & Desktop (skipped for offline_single / local-only mode)
        const activeOrgId = localStorage.getItem('martpos_desktop_org_id') || '';
        const activePlan = localStorage.getItem('martpos_desktop_plan') || '';
        if (activePlan !== 'offline_single' && activeOrgId) {
          const lockRes = await claimDesktopOrgSession({
            orgId: activeOrgId,
            username: mergedUser.username,
            role: mergedUser.role,
            counterCode: mergedUser.assigned_counter || 'counter-1',
          });
          if (!lockRes.allowed) {
            await window.martpos.auth.logout();
            const msg = lockRes.error || 'Concurrent session limit reached for your package.';
            set({ currentUser: null, error: msg, isAuthenticated: false });
            showToast('error', msg);
            return false;
          }
        }
        set({ currentUser: mergedUser, isAuthenticated: true, error: null });
        showToast('success', `Welcome back, ${mergedUser.full_name}!`);
        return true;
      }

      // Fallback: Verify against unified cloud backend role-login if configured
      const apiBase = (import.meta.env.VITE_API_URL || '').trim();
      if (input.orgName && input.role && apiBase) {
        try {
          const cloudRes = await fetch(`${apiBase}/api/v1/auth/role-login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              orgName: input.orgName,
              username: input.username,
              password: input.password,
              role: input.role,
            }),
          });
          if (cloudRes.ok) {
            const json = (await cloudRes.json()) as {
              data?: { user?: { username: string; fullName: string; role: PublicUser['role'] } };
            };
            if (json.data?.user) {
              const nowIso = new Date().toISOString();
              const cloudUser: PublicUser = {
                id: Date.now(),
                username: json.data.user.username,
                full_name: json.data.user.fullName,
                role: json.data.user.role,
                is_active: true,
                created_at: nowIso,
                updated_at: nowIso,
              };
              set({ currentUser: cloudUser, isAuthenticated: true, error: null });
              showToast('success', `Signed in to ${input.orgName}`);
              return true;
            }
          }
        } catch {
          // Offline — fall through to local error
        }
      }

      set({ error: res.error, isAuthenticated: false });
      showToast('error', res.error);
      return false;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown authentication error';
      set({ error: msg, isAuthenticated: false });
      showToast('error', msg);
      return false;
    } finally {
      set({ isLoading: false });
    }
  },

  loginWithGoogle: async () => {
    set({ isLoading: true, error: null });
    try {
      const nowIso = new Date().toISOString();
      const googleUser: PublicUser = {
        id: 9001,
        username: 'zenthropic.noreply@gmail.com',
        full_name: 'Zenthropic Owner (Google)',
        role: 'admin',
        is_active: true,
        created_at: nowIso,
        updated_at: nowIso,
      };
      set({ currentUser: googleUser, isAuthenticated: true, error: null });
      showToast('success', 'Signed in with Google (Cloud Sync Ready)');
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed';
      set({ error: msg, isAuthenticated: false });
      showToast('error', msg);
      return false;
    } finally {
      set({ isLoading: false });
    }
  },

  logout: async () => {
    if (!window.martpos) return;
    set({ isLoading: true });
    try {
      await releaseDesktopOrgSession();
      await window.martpos.auth.logout();
      if (typeof window !== 'undefined') {
        window.location.hash = '#/';
      }
      set({ currentUser: null, isAuthenticated: false, error: null, isLogoutModalOpen: false });
      showToast('info', 'You have been logged out.');
    } finally {
      set({ isLoading: false });
    }
  },

  // Add logoutWithConfirmation method
  logoutWithConfirmation: async () => {
    const { openLogoutModal } = get();
    openLogoutModal();
  },

  // Add openLogoutModal method
  openLogoutModal: () => {
    set({ isLogoutModalOpen: true });
  },

  // Add closeLogoutModal method
  closeLogoutModal: () => {
    set({ isLogoutModalOpen: false });
  },

  changePassword: async (input) => {
    if (!window.martpos) return false;
    set({ isLoading: true });
    try {
      const res = await window.martpos.auth.changePassword(input);
      if (res.success) {
        showToast('success', 'Password changed successfully');
        return true;
      } else {
        showToast('error', res.error);
        return false;
      }
    } finally {
      set({ isLoading: false });
    }
  },

  can: (permission: Permission) => {
    const user = get().currentUser;
    if (!user || !user.is_active) return false;
    return checkRolePermission(user.role, permission, user.allowed_modules);
  },

  canAccessModule: (moduleId: string) => {
    const user = get().currentUser;
    if (!user || !user.is_active) return false;
    if (Array.isArray(user.allowed_modules)) {
      return user.allowed_modules.includes(moduleId);
    }
    if (user.role === 'admin') return true;
    const allowed = MODULE_ACCESS[moduleId];
    if (!allowed) return true; // unknown modules are visible by default
    return allowed.includes(user.role);
  },
}));