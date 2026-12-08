import { useEffect, useState } from 'react';
import { PageHeader } from '@renderer/components/ui/PageHeader';
import { Button } from '@renderer/components/ui/Button';
import { Badge } from '@renderer/components/ui/Badge';
import { LoadingState } from '@renderer/components/ui/LoadingState';
import { EmptyState } from '@renderer/components/ui/EmptyState';
import { useUsersStore } from '@renderer/stores/usersStore';
import { useAuthStore } from '@renderer/stores/authStore';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { UserModal } from './UserModal';
import { ResetPasswordModal } from './ResetPasswordModal';
import { UserPermissionsModal } from './UserPermissionsModal';
import type { PublicUser } from '@shared/types/auth';
import { UserPlus, KeyRound, Edit2, ShieldAlert, ShieldCheck, Users, Monitor } from 'lucide-react';

const PLAN_LABELS: Record<string, string> = {
  free_trial: '7-Day Free Trial',
  trial: '7-Day Free Trial',
  offline_single: 'Offline Desktop Only',
  single: 'Single Counter',
  single_counter: 'Single Counter',
  three_counters: 'Growth (3 Counters)',
  six_counters: 'SuperMart (6 Counters)',
  custom: 'Enterprise Custom',
  enterprise: 'Enterprise Custom',
};

export function UsersPage(): React.JSX.Element {
  const { users, isLoading, loadUsers } = useUsersStore();
  const { can, currentUser } = useAuthStore();
  const canManageUsers = can('users.manage');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [userToEdit, setUserToEdit] = useState<PublicUser | null>(null);
  const [userToReset, setUserToReset] = useState<PublicUser | null>(null);
  const [userToPermissions, setUserToPermissions] = useState<PublicUser | null>(null);
  const [planTier, setPlanTier] = useState<string>('single');
  const [maxCounters, setMaxCounters] = useState<number>(1);
  const [activeSessionCount, setActiveSessionCount] = useState<number>(0);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    let active = true;
    const loadQuota = async () => {
      try {
        const raw = localStorage.getItem('martpos_user');
        const parsed = raw ? (JSON.parse(raw) as { orgId?: string; storeName?: string; maxCounters?: number; plan?: string }) : {};
        if (typeof parsed.maxCounters === 'number' && parsed.maxCounters >= 1 && active) {
          setMaxCounters(parsed.maxCounters);
        }
        if (parsed.plan && active) setPlanTier(parsed.plan);

        const sb = getSupabase();
        if (sb && isSupabaseConfigured && (parsed.orgId || parsed.storeName)) {
          const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
          let resolvedOrgId = parsed.orgId && uuidRegex.test(parsed.orgId) ? parsed.orgId : '';
          if (!resolvedOrgId && parsed.storeName) {
            const { data: orgRow } = await sb
              .from('organizations')
              .select('id')
              .ilike('name', parsed.storeName)
              .limit(1)
              .maybeSingle();
            if (orgRow?.id) resolvedOrgId = String(orgRow.id);
          }
          if (resolvedOrgId && active) {
            const [{ data: subRow }, { count }] = await Promise.all([
              sb
                .from('subscriptions')
                .select('plan, max_counters')
                .eq('org_id', resolvedOrgId)
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle(),
              sb
                .from('active_sessions')
                .select('id', { count: 'exact', head: true })
                .eq('org_id', resolvedOrgId)
                .gte('last_seen', new Date(Date.now() - 15 * 60_000).toISOString()),
            ]);
            if (subRow && active) {
              if (subRow.plan) setPlanTier(String(subRow.plan));
              if (typeof subRow.max_counters === 'number' && subRow.max_counters >= 1) {
                setMaxCounters(subRow.max_counters);
              }
            }
            if (typeof count === 'number' && active) {
              setActiveSessionCount(count);
            }
          }
        }
      } catch {
        // offline fallback
      }
    };
    void loadQuota();
    return () => {
      active = false;
    };
  }, [users.length]);

  if (!can('users.view')) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Staff & User Management"
          description="Manage operator logins, roles, and access permissions"
        />
        <div className="mt-8 p-8 bg-white border border-surface-border rounded-2xl text-center flex flex-col items-center shadow-xs dark:bg-slate-900 dark:border-slate-800">
          <ShieldAlert className="w-12 h-12 text-amber-500 mb-3" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white mb-1">Access Restricted</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
            You do not have permission to manage staff accounts. Please contact a system administrator.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff & User Management"
        description={
          canManageUsers
            ? 'Manage counter operator accounts, staff roles, and access control'
            : 'View staff accounts and assigned roles'
        }
        actions={
          canManageUsers ? (
            <Button
              variant="primary"
              onClick={() => {
                setIsCreateOpen(true);
              }}
              leftIcon={<UserPlus className="w-4 h-4" />}
            >
              Add Staff User
            </Button>
          ) : undefined
        }
      />

      {/* Package & Counter Quota Banner */}
      {(() => {
        const activeStaffCount = users.filter((u) => u.is_active && u.role !== 'admin').length;
        const usedCounters = Math.max(activeStaffCount, activeSessionCount);
        const remainingCounters = Math.max(0, maxCounters - activeStaffCount);
        const pct = Math.min(100, Math.round((activeStaffCount / Math.max(1, maxCounters)) * 100));
        const planTitle = PLAN_LABELS[planTier.toLowerCase()] || planTier.replace(/_/g, ' ').toUpperCase();
        return (
          <div className="rounded-2xl border border-amber-200/80 bg-gradient-to-r from-amber-50/80 via-white to-emerald-50/60 p-4 shadow-xs dark:border-amber-500/25 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                  <Monitor className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Active Package: <span className="text-amber-600 dark:text-amber-400">{planTitle}</span>
                    </h3>
                    <Badge variant={remainingCounters > 0 ? 'success' : 'warning'}>
                      {remainingCounters > 0
                        ? `${remainingCounters} Counter Slot${remainingCounters > 1 ? 's' : ''} Available`
                        : 'Counter Limit Reached'}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    Your package includes <strong>{maxCounters} Counter{maxCounters > 1 ? 's' : ''}</strong>. Currently{' '}
                    <strong>{activeStaffCount}</strong> staff counter account{activeStaffCount === 1 ? '' : 's'} active
                    {activeSessionCount > 0 ? ` (${activeSessionCount} live terminal session${activeSessionCount === 1 ? '' : 's'} online)` : ''}.
                  </p>
                </div>
              </div>
              <div className="w-full md:w-64 shrink-0 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-slate-600 dark:text-slate-400">Counters Active</span>
                  <span className="text-slate-900 dark:text-white font-mono">
                    {usedCounters} / {maxCounters}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      pct >= 100 ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <div className="rounded-2xl border border-surface-border bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
        {isLoading ? (
          <div className="p-8">
            <LoadingState message="Loading staff accounts..." />
          </div>
        ) : users.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Users}
              title="No Staff Accounts Found"
              description="Create your first cashier or store manager user account."
              action={
                canManageUsers ? (
                  <Button
                    variant="primary"
                    onClick={() => {
                      setIsCreateOpen(true);
                    }}
                  >
                    Add Staff User
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="data-table-header">
                <tr>
                  <th className="py-3 px-4">Operator</th>
                  <th className="py-3 px-4">Username</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Created Date</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => {
                  const isCurrent = currentUser?.id === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-white">
                        {u.full_name}{' '}
                        {isCurrent && (
                          <span className="text-[10px] text-brand-600 bg-brand-50 dark:bg-brand-950/60 dark:text-brand-300 px-2 py-0.5 rounded-full ml-1 font-mono font-bold">
                            You
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300 font-mono font-medium">{u.username}</td>
                      <td className="py-3.5 px-4">
                        <Badge
                          variant={
                            u.role === 'admin'
                              ? 'brand'
                              : u.role === 'store_manager'
                                ? 'warning'
                                : u.role === 'finance'
                                  ? 'success'
                                  : 'neutral'
                          }
                        >
                          {u.role === 'admin'
                            ? 'Administrator'
                            : u.role === 'store_manager'
                              ? 'Store Manager'
                              : u.role === 'finance'
                                ? 'Finance'
                                : 'Cashier'}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4">
                        <Badge variant={u.is_active ? 'success' : 'danger'}>
                          {u.is_active ? 'Active' : 'Deactivated'}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 font-mono">{u.created_at.split('T')[0]}</td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {canManageUsers && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setUserToPermissions(u);
                              }}
                              title="Screen-level permissions"
                              className="text-brand-600 hover:text-brand-700 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-950/40 p-2 min-h-8"
                            >
                              <ShieldCheck className="w-4 h-4" />
                            </Button>
                          )}
                          {canManageUsers && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setUserToReset(u);
                              }}
                              title="Reset password"
                              className="text-amber-600 hover:text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/40 p-2 min-h-8"
                            >
                              <KeyRound className="w-4 h-4" />
                            </Button>
                          )}
                          {canManageUsers && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setUserToEdit(u);
                              }}
                              title="Edit user"
                              className="p-2 min-h-8 text-slate-600 dark:text-slate-300"
                            >
                              <Edit2 className="w-4 h-4" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {isCreateOpen && (
        <UserModal
          isOpen={isCreateOpen}
          onClose={() => {
            setIsCreateOpen(false);
          }}
          userToEdit={null}
        />
      )}

      {userToEdit && (
        <UserModal
          isOpen={Boolean(userToEdit)}
          onClose={() => {
            setUserToEdit(null);
          }}
          userToEdit={userToEdit}
        />
      )}

      {userToReset && (
        <ResetPasswordModal
          isOpen={Boolean(userToReset)}
          onClose={() => {
            setUserToReset(null);
          }}
          user={userToReset}
        />
      )}

      {userToPermissions && (
        <UserPermissionsModal
          isOpen={Boolean(userToPermissions)}
          onClose={() => {
            setUserToPermissions(null);
          }}
          user={userToPermissions}
        />
      )}
    </div>
  );
}
