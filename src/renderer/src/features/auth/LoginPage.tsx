import { useState } from 'react';
import { useAuthStore } from '@renderer/stores/authStore';
import { useSettingsStore } from '@renderer/stores/settingsStore';
import { Button } from '@renderer/components/ui/Button';
import { Input } from '@renderer/components/ui/Input';
import { Crown, Lock, User, Eye, EyeOff, ShieldCheck, Store, Sun, Moon } from 'lucide-react';
import { APP_NAME } from '@shared/constants/app';
import type { UserRole } from '@shared/types/auth';

const ROLES: Array<{ id: UserRole; label: string }> = [
  { id: 'admin', label: 'Admin' },
  { id: 'store_manager', label: 'Manager' },
  { id: 'cashier', label: 'Cashier' },
  { id: 'finance', label: 'Finance' },
];

export function LoginPage(): React.JSX.Element {
  const { login, isLoading, error } = useAuthStore();
  const { settings } = useSettingsStore();
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [selectedRole, setSelectedRole] = useState<UserRole>('admin');
  const [orgName, setOrgName] = useState(settings['store.name'] || '');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const isLight = theme === 'light';
  const storeName = settings['store.name'] || APP_NAME;
  const storeLogo = settings['store.logo'];

  const handleSubmit = async (e: React.SyntheticEvent): Promise<void> => {
    e.preventDefault();
    if (!username.trim() || !password) return;
    await login({ username, password, orgName: orgName.trim() || storeName, role: selectedRole });
  };

  return (
    <div
      className={`min-h-screen w-full flex flex-col justify-center items-center p-4 relative overflow-hidden select-none transition-colors ${
        isLight ? 'bg-slate-50 text-slate-900' : 'bg-slate-950 text-slate-100'
      }`}
    >
      <div
        className={`w-full max-w-md rounded-2xl border p-8 relative z-10 ${
          isLight
            ? 'bg-white border-slate-200 shadow-xl shadow-slate-200/60'
            : 'bg-slate-900 border-slate-800 shadow-2xl'
        }`}
      >
        {/* Top Light/Dark Toggle */}
        <div className="flex justify-end mb-2">
          <button
            type="button"
            onClick={() => setTheme(isLight ? 'dark' : 'light')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition ${
              isLight
                ? 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
                : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            {isLight ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5 text-amber-400" />}
            <span>{isLight ? 'Dark' : 'Light'}</span>
          </button>
        </div>

        {/* Brand Header */}
        <div className="flex flex-col items-center mb-6 text-center">
          {storeLogo ? (
            <div className="w-14 h-14 rounded-2xl flex items-center justify-center bg-white p-1 mb-3 shadow border border-slate-200 overflow-hidden">
              <img src={storeLogo} alt={storeName} className="h-full w-full object-contain" />
            </div>
          ) : (
            <div className="w-14 h-14 bg-amber-500 rounded-2xl flex items-center justify-center text-slate-950 mb-3 shadow-md">
              <Crown className="w-8 h-8 fill-slate-950 stroke-[1.75]" />
            </div>
          )}
          <h1 className="text-xl font-black tracking-tight uppercase">{storeName}</h1>
          <p className={`text-xs font-medium mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
            Enterprise Desktop POS & Inventory
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-600 dark:text-rose-300 text-xs font-medium flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="space-y-4"
        >
          {/* Role Selector */}
          <div>
            <label className={`block text-xs font-semibold mb-1.5 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
              Select Role
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {ROLES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedRole(r.id)}
                  className={`py-2 px-1 rounded-lg border text-xs font-bold transition ${
                    selectedRole === r.id
                      ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : isLight
                        ? 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        : 'border-slate-800 bg-slate-950 text-slate-400 hover:bg-slate-800'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className={`block text-xs font-semibold mb-1.5 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
              Organization Name
            </label>
            <div className="relative">
              <Store className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input
                type="text"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="Enter organization name"
                className={`pl-10 h-10 ${isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-slate-100'}`}
              />
            </div>
          </div>

          <div>
            <label className={`block text-xs font-semibold mb-1.5 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
              Username / Operator ID
            </label>
            <div className="relative">
              <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input
                type="text"
                autoFocus
                required
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                }}
                placeholder="Enter username"
                className={`pl-10 h-10 ${isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-slate-100'}`}
              />
            </div>
          </div>

          <div>
            <label className={`block text-xs font-semibold mb-1.5 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
              Access Password
            </label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                }}
                placeholder="Enter password"
                className={`pl-10 pr-10 h-10 ${isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-slate-100'}`}
              />
              <button
                type="button"
                onClick={() => {
                  setShowPassword(!showPassword);
                }}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                tabIndex={-1}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <Button
            type="submit"
            variant="primary"
            className="w-full min-h-11 text-sm font-bold mt-2 shadow-sm"
            disabled={isLoading || !username.trim() || !password}
          >
            {isLoading ? 'Signing In...' : `Sign In as ${ROLES.find((r) => r.id === selectedRole)?.label}`}
          </Button>
        </form>

        <div className={`mt-6 pt-4 border-t flex items-center justify-between text-[11px] ${isLight ? 'border-slate-200 text-slate-500' : 'border-slate-800 text-slate-400'}`}>
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span>Offline SQLite + Cloud Sync</span>
          </div>
          <span>Powered by Zenthropic Technologies</span>
        </div>
      </div>
    </div>
  );
}
