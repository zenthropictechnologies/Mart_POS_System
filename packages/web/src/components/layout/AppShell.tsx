import { useState, useEffect, useRef, type ReactNode } from 'react';
import type { AppInfo } from '@shared/types/app';
import { Sidebar } from '@renderer/components/layout/Sidebar';
import { Header } from '@renderer/components/layout/Header';
import { ActivationModal } from '@renderer/features/licensing/ActivationModal';
import { useAuthStore } from '@renderer/stores/authStore';
import { useSettingsStore } from '@renderer/stores/settingsStore';
import { showToast } from '@renderer/components/ui/Toast';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { Megaphone, X } from 'lucide-react';

interface AppShellProps {
  appInfo: AppInfo;
  children: ReactNode;
}

export function AppShell({ appInfo, children }: AppShellProps): React.JSX.Element {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);
  const [broadcastMsg, setBroadcastMsg] = useState<string | null>(null);
  const { isAuthenticated, logout } = useAuthStore();
  const { settings } = useSettingsStore();

  useEffect(() => {
    if (!isAuthenticated) return;
    const sb = getSupabase();
    if (!sb || !isSupabaseConfigured) return;
    let active = true;
    const fetchBroadcast = async () => {
      try {
        const { data } = await sb
          .from('audit_logs')
          .select('details')
          .eq('action', 'GLOBAL_BROADCAST')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!active) return;
        const msg = typeof data?.details === 'string' ? data.details.trim() : '';
        if (!msg || msg === '__CLEAR__') {
          setBroadcastMsg(null);
        } else {
          setBroadcastMsg(msg);
        }
      } catch {
        // ignore
      }
    };
    void fetchBroadcast();
    const timer = setInterval(() => void fetchBroadcast(), 60_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [isAuthenticated]);

  const timeoutMinutes = Number(settings['security.session_timeout_minutes']) || 60;
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (!isAuthenticated || timeoutMinutes <= 0) return;

    const timeoutMs = timeoutMinutes * 60 * 1000;

    const resetTimer = (): void => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => {
        showToast(
          'warning',
          `Session timed out after ${String(timeoutMinutes)} minutes of inactivity.`,
        );
        void logout();
      }, timeoutMs);
    };

    const events = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart'];
    events.forEach((event) => {
      window.addEventListener(event, resetTimer, { passive: true });
    });

    resetTimer();

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      events.forEach((event) => {
        window.removeEventListener(event, resetTimer);
      });
    };
  }, [isAuthenticated, timeoutMinutes, logout]);

  const toggleSidebar = (): void => {
    setIsCollapsed((prev) => !prev);
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-surface-muted text-slate-900 font-sans dark:bg-navy-900 dark:text-slate-100">
      <Sidebar isCollapsed={isCollapsed} onToggle={toggleSidebar} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {broadcastMsg && (
          <div className="bg-amber-500 text-slate-950 px-4 py-1.5 text-xs font-bold flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Megaphone className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{broadcastMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setBroadcastMsg(null)}
              className="p-0.5 rounded hover:bg-black/10 shrink-0"
              aria-label="Dismiss announcement"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        <Header appInfo={appInfo} onToggleSidebar={toggleSidebar} />
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
      <ActivationModal />
    </div>
  );
}
