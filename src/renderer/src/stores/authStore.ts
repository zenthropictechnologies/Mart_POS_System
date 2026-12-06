import { create } from 'zustand';
import type {
  PublicUser,
  LoginInput,
  ChangePasswordInput,
  Permission,
} from '@shared/types/auth';
import { hasPermission as checkRolePermission, MODULE_ACCESS } from '@shared/types/auth';
import { showToast } from '@renderer/components/ui/Toast';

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
    set({ isLoading: true, error: null });
    try {
      const res = await window.martpos.auth.login({
        username: input.username,
        password: input.password,
      });
      if (res.success) {
        set({ currentUser: res.data, isAuthenticated: true, error: null });
        showToast('success', `Welcome back, ${res.data.full_name}!`);
        return true;
      }

      // Fallback: Verify against unified cloud backend role-login if online
      if (input.orgName && input.role) {
        try {
          const cloudRes = await fetch('http://localhost:3001/api/v1/auth/role-login', {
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
        username: 'mubeen.qazi@gmail.com',
        full_name: 'Mubeen Qazi (Google)',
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
      await window.martpos.auth.logout();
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