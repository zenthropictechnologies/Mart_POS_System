import { create } from 'zustand';
import type {
  PublicUser,
  CreateUserInput,
  UpdateUserInput,
  ResetPasswordInput,
} from '@shared/types/auth';
import { showToast } from '@renderer/components/ui/Toast';
import { useAuthStore } from './authStore';

interface UsersState {
  users: PublicUser[];
  isLoading: boolean;
  selectedUser: PublicUser | null;
  error: string | null;

  loadUsers: () => Promise<void>;
  selectUser: (user: PublicUser | null) => void;
  createUser: (input: CreateUserInput) => Promise<PublicUser | null>;
  updateUser: (input: UpdateUserInput) => Promise<boolean>;
  resetPassword: (input: ResetPasswordInput) => Promise<boolean>;
  updateUserPermissions: (userId: number, allowedModules: string[]) => Promise<boolean>;
}

export const useUsersStore = create<UsersState>((set, get) => ({
  users: [],
  isLoading: false,
  selectedUser: null,
  error: null,

  loadUsers: async () => {
    if (!window.martpos) return;
    set({ isLoading: true, error: null });
    try {
      const res = await window.martpos.users.list();
      if (res.success) {
        set({ users: res.data });
      } else {
        set({ error: res.error });
        showToast('error', res.error);
      }
    } finally {
      set({ isLoading: false });
    }
  },

  selectUser: (user) => {
    set({ selectedUser: user });
  },

  createUser: async (input) => {
    if (!window.martpos) return null;
    const res = await window.martpos.users.create(input);
    if (res.success) {
      showToast('success', `Staff user "${res.data.username}" created successfully`);
      void get().loadUsers();
      // Best-effort sync of staff user to Supabase org_staff for cloud-enabled plans
      try {
        const orgId = localStorage.getItem('martpos_desktop_org_id') || '';
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (uuidRegex.test(orgId)) {
          const sbUrl = 'https://qgjlslimzuwhltuyjdya.supabase.co';
          const sbAnon =
            'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFnamxzbGltenV3aGx0dXlqZHlhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1NDA4MTIsImV4cCI6MjExMjExNjgxMn0.zVnLzWKm2X4NSzv7QIUgPq5Yy2hXZCh4Novgv5q5_L4';
          void fetch(`${sbUrl}/rest/v1/org_staff?on_conflict=org_id,username`, {
            method: 'POST',
            headers: {
              apikey: sbAnon,
              Authorization: `Bearer ${sbAnon}`,
              'Content-Type': 'application/json',
              Prefer: 'resolution=merge-duplicates',
            },
            body: JSON.stringify({
              org_id: orgId,
              username: res.data.username,
              full_name: res.data.full_name,
              role: res.data.role,
              allowed_modules: input.allowed_modules ?? ['*'],
              assigned_counter: input.role === 'cashier' ? (input.assigned_counter || 'counter-1') : 'counter-1',
              is_active: true,
            }),
          });
        }
      } catch {
        // Offline or non-cloud plan — SQLite remains source of truth
      }
      return res.data;
    }
    showToast('error', res.error);
    return null;
  },

  updateUser: async (input) => {
    if (!window.martpos) return false;
    const res = await window.martpos.users.update(input);
    if (res.success) {
      showToast('success', 'User profile updated successfully');
      void get().loadUsers();
      return true;
    }
    showToast('error', res.error);
    return false;
  },

  resetPassword: async (input) => {
    if (!window.martpos) return false;
    const res = await window.martpos.users.resetPassword(input);
    if (res.success) {
      showToast('success', 'Password reset successfully');
      return true;
    }
    showToast('error', res.error);
    return false;
  },

  updateUserPermissions: async (userId: number, allowedModules: string[]) => {
    if (!window.martpos) return false;
    const res = await window.martpos.users.updatePermissions(userId, allowedModules);
    if (res.success) {
      const targetUser = get().users.find((u) => u.id === userId);
      const currentAuthUser = useAuthStore.getState().currentUser;
      if (currentAuthUser && currentAuthUser.id === userId) {
        showToast('success', 'Screen access permissions saved successfully');
      } else {
        const name = targetUser ? `@${targetUser.username}` : 'User';
        showToast('success', `Permissions updated. ${name} will see these changes the next time they log in.`);
      }
      // Best-effort sync org-scoped permissions to Supabase org_staff
      try {
        const orgId = localStorage.getItem('martpos_desktop_org_id') || '';
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (targetUser && uuidRegex.test(orgId)) {
          const sbUrl = 'https://qgjlslimzuwhltuyjdya.supabase.co';
          const sbAnon =
            'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFnamxzbGltenV3aGx0dXlqZHlhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1NDA4MTIsImV4cCI6MjExMjExNjgxMn0.zVnLzWKm2X4NSzv7QIUgPq5Yy2hXZCh4Novgv5q5_L4';
          void fetch(
            `${sbUrl}/rest/v1/org_staff?org_id=eq.${encodeURIComponent(orgId)}&username=eq.${encodeURIComponent(targetUser.username.toLowerCase())}`,
            {
              method: 'PATCH',
              headers: {
                apikey: sbAnon,
                Authorization: `Bearer ${sbAnon}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                allowed_modules: allowedModules,
                updated_at: new Date().toISOString(),
              }),
            },
          );
        }
      } catch {
        // Offline — SQLite remains source of truth
      }
      void get().loadUsers();
      return true;
    }
    showToast('error', res.error);
    return false;
  },
}));
