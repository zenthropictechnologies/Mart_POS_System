import { useEffect, useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import type { AppInfo } from '@shared/types/app';
import { AppShell } from '@/components/layout/AppShell';
import { AppRoutes } from '@/routes';
import { ErrorState } from '@/components/ui/ErrorState';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ToastProvider } from '@/components/ui/Toast';
import { useAuthStore, type StaffRole } from '@/stores/authStore';
import { heartbeatOrgSession } from '@/lib/sessionLock';
import { syncOrgSnapshotToCloud, hydrateOrgSnapshotFromCloud, hasLocalBusinessData } from '@/lib/martposWebAdapter';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { showToast } from '@/components/ui/Toast';
import { useSettingsStore } from '@/stores/settingsStore';
import { useThemeStore } from '@/stores/themeStore';
import { useLicensingStore } from '@/stores/licensingStore';
import { LoginPage } from '@/features/auth/LoginPage';
import { MartPosProductShowcase } from '@/features/landing/MartPosProductShowcase';
import { UatGatekeeper } from '@/components/shell/UatGatekeeper';
import { OnlineGuard } from '@/components/shell/OnlineGuard';
import { LicenseGate } from '@/components/shell/LicenseGate';
import { Crown, Loader2, Database, ShieldCheck } from 'lucide-react';
import { APP_NAME } from '@shared/constants/app';

export default function App(): React.JSX.Element {
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showLogin, setShowLogin] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const h = window.location.hash.toLowerCase();
      const s = window.location.search.toLowerCase();
      return h.includes('login') || h.includes('register') || s.includes('login') || s.includes('register');
    }
    return false;
  });

  useEffect(() => {
    const handleLocation = () => {
      const h = window.location.hash.toLowerCase();
      const s = window.location.search.toLowerCase();
      if (h.includes('login') || h.includes('register') || s.includes('login') || s.includes('register')) {
        setShowLogin(true);
      }
    };
    window.addEventListener('hashchange', handleLocation);
    window.addEventListener('popstate', handleLocation);
    return () => {
      window.removeEventListener('hashchange', handleLocation);
      window.removeEventListener('popstate', handleLocation);
    };
  }, []);
  const { isAuthenticated, isInitializing, initAuth, currentUser, applyLivePermissions } = useAuthStore();
  const { loadSettings } = useSettingsStore();
  const { initTheme } = useThemeStore();
  const { loadStatus: loadLicenseStatus } = useLicensingStore();

  useEffect(() => {
    if (!isAuthenticated || !currentUser?.orgId) return;
    const orgId = currentUser.orgId;
    const syncOnBoot = async () => {
      if (!hasLocalBusinessData(orgId)) {
        await hydrateOrgSnapshotFromCloud(orgId);
      } else if (currentUser.role === 'admin') {
        void syncOrgSnapshotToCloud(orgId);
      }
      await Promise.all([loadSettings(), loadLicenseStatus()]);
    };
    void syncOnBoot();
    const interval = setInterval(() => {
      void heartbeatOrgSession(orgId);
    }, 60_000);
    return () => clearInterval(interval);
  }, [isAuthenticated, currentUser?.orgId, currentUser?.role, loadSettings, loadLicenseStatus]);

  // Live permission sync for logged-in subusers (Realtime WebSocket + 8s polling fallback)
  useEffect(() => {
    if (!isAuthenticated || !currentUser?.orgId || currentUser.role === 'admin') return;
    const sb = getSupabase();
    if (!sb || !isSupabaseConfigured) return;

    const orgId = currentUser.orgId;
    const uname = (currentUser.username || '').toLowerCase();

    const applyIfChanged = (row: {
      allowed_modules?: unknown;
      role?: unknown;
      is_active?: unknown;
      assigned_counter?: unknown;
    }) => {
      if (row.is_active === false) {
        showToast('error', 'Your account has been deactivated by an administrator.');
        applyLivePermissions({ is_active: false });
        return;
      }
      const nextModules = Array.isArray(row.allowed_modules) ? (row.allowed_modules as string[]) : undefined;
      const latestUser = useAuthStore.getState().currentUser;
      const prevStr = JSON.stringify(latestUser?.allowed_modules ?? []);
      const nextStr = JSON.stringify(nextModules ?? []);
      const nextRole = typeof row.role === 'string' ? (row.role as StaffRole) : undefined;
      const nextCounter = typeof row.assigned_counter === 'string' ? row.assigned_counter : undefined;

      if (prevStr !== nextStr || (nextRole && nextRole !== latestUser?.role) || (nextCounter && nextCounter !== latestUser?.assigned_counter)) {
        applyLivePermissions({
          allowed_modules: nextModules,
          role: nextRole,
          assigned_counter: nextCounter,
          is_active: true,
        });
        if (prevStr !== nextStr) {
          showToast('info', 'Your screen permissions were updated by your administrator.');
        }
      }
    };

    const fetchLatestPerms = async () => {
      try {
        const { data } = await sb
          .from('org_staff')
          .select('allowed_modules, role, is_active, assigned_counter')
          .eq('org_id', orgId)
          .ilike('username', uname)
          .limit(1)
          .maybeSingle();
        if (data) applyIfChanged(data);
      } catch {
        // ignore transient network errors
      }
    };

    void fetchLatestPerms();
    const pollTimer = setInterval(() => {
      void fetchLatestPerms();
    }, 8_000);

    const channel = sb
      .channel(`staff-perms-${orgId}-${uname}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'org_staff', filter: `org_id=eq.${orgId}` },
        (payload) => {
          const row = payload.new as Record<string, unknown> | undefined;
          if (row && String(row.username || '').toLowerCase() === uname) {
            applyIfChanged(row);
          }
        },
      )
      .subscribe();

    return () => {
      clearInterval(pollTimer);
      void sb.removeChannel(channel);
    };
  }, [isAuthenticated, currentUser?.orgId, currentUser?.username, currentUser?.role, applyLivePermissions]);

  useEffect(() => {
    let cancelled = false;

    async function initializeSystem(): Promise<void> {
      try {
        if (!window.martpos) {
          throw new Error('MartPOS system adapter is unavailable.');
        }
        const [info] = await Promise.all([
          window.martpos.app.getInfo(),
          loadSettings(),
          initAuth(),
        ]);

        if (!cancelled) {
          setAppInfo(info);
          const currentSettings = useSettingsStore.getState().settings;
          initTheme(currentSettings['theme.accent'], currentSettings['theme.mode']);
        }
      } catch (loadError) {
        if (!cancelled) {
          const message =
            loadError instanceof Error ? loadError.message : 'Failed to load application info.';
          setError(message);
        }
      }
    }

    void initializeSystem();

    return () => {
      cancelled = true;
    };
  }, [initAuth, loadSettings, initTheme]);

  if (error) {
    return (
      <div className="flex h-screen w-screen items-center justify-center p-8 bg-slate-900 text-slate-100">
        <ErrorState
          title="Application Initialization Error"
          message={error}
          onRetry={() => {
            window.location.reload();
          }}
        />
      </div>
    );
  }

  if (!appInfo || isInitializing) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center bg-slate-950 text-slate-100 select-none">
        <div className="flex flex-col items-center max-w-sm text-center px-6 animate-in fade-in zoom-in-95 duration-300">
          <div className="relative mb-6">
            <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 shadow-2xl ring-4 ring-amber-500/20 animate-pulse">
              <Crown className="h-11 w-11 fill-slate-950 stroke-[1.75]" aria-hidden="true" />
            </div>
            <div className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 text-white shadow-md">
              <ShieldCheck className="h-4 w-4" />
            </div>
          </div>

          <h1 className="text-2xl font-black tracking-tight text-white uppercase">{APP_NAME}</h1>
          <p className="text-xs font-semibold text-amber-400 mt-0.5 tracking-wider uppercase">
            Retail POS & Cloud Inventory System
          </p>

          <div className="mt-8 flex items-center gap-2.5 rounded-full bg-slate-900 px-4 py-2 border border-slate-800 text-xs font-medium text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-brand-500" />
            <span>Connecting to MartPOS Cloud Engine...</span>
          </div>

          <div className="mt-6 flex items-center gap-4 text-[11px] text-slate-400">
            <div className="flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5 text-emerald-500" />
              <span>Multi-Tenant Supabase Cloud</span>
            </div>
            <span>·</span>
            <span>Version 0.1.0-web</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <UatGatekeeper>
      <OnlineGuard>
        <ErrorBoundary>
        <ToastProvider>
          {!isAuthenticated ? (
            showLogin ? (
              <LoginPage onBack={() => {
                setShowLogin(false);
                if (window.location.hash) {
                  window.history.replaceState(null, '', window.location.pathname + window.location.search);
                }
              }} />
            ) : (
              <MartPosProductShowcase onProceedToLogin={() => setShowLogin(true)} />
            )
          ) : (
            <LicenseGate>
              <MemoryRouter initialEntries={[typeof window !== 'undefined' ? window.location.pathname || '/' : '/']}>
                <AppShell appInfo={appInfo}>
                  <AppRoutes />
                </AppShell>
              </MemoryRouter>
            </LicenseGate>
          )}
        </ToastProvider>
      </ErrorBoundary>
      </OnlineGuard>
    </UatGatekeeper>
  );
}
