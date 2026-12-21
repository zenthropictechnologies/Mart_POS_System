import React, { useEffect, useState } from 'react';
import {
  Building2,
  Crown,
  Monitor,
  Layers,
  RefreshCw,
  Search,
  CalendarPlus,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  KeyRound,
  Ban,
  Copy,
} from 'lucide-react';
import { getSupabase } from '@/lib/supabase';
import { ENV_CONFIG } from '@/config/env';

interface MartOrgRow {
  orgId: string;
  name: string;
  ownerEmail: string;
  phone: string;
  city: string;
  plan: 'single' | 'three_counters' | 'six_counters' | 'custom' | 'trial' | 'starter' | 'pro' | 'enterprise';
  status: string;
  maxCounters: number;
  countersCount: number;
  trialEndsAt: string | null;
  createdAt: string;
}

const PLAN_BADGE_STYLES: Record<string, string> = {
  custom: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30',
  enterprise: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30',
  six_counters: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 border-cyan-500/30',
  pro: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 border-cyan-500/30',
  three_counters: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
  starter: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
  single: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-300 dark:border-slate-700',
  trial: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-300 dark:border-slate-700',
};

export function MasterAdminPage(): React.JSX.Element {
  const [marts, setMarts] = useState<MartOrgRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [dataSource, setDataSource] = useState<'server' | 'supabase' | 'demo'>('demo');
  const [search, setSearch] = useState('');
  const [counterFilter, setCounterFilter] = useState<'all' | 'multi' | 'single'>('all');
  const [planFilter, setPlanFilter] = useState<string>('all');
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [issuedKey, setIssuedKey] = useState<{ orgName: string; key: string } | null>(null);

  const apiBase = (ENV_CONFIG.apiUrl || '').trim();

  const loadOrganizations = async (): Promise<void> => {
    setLoading(true);
    setActionMsg(null);

    // 1. Try Unified Backend Server (/api/v1/master-admin/organizations) if configured
    if (apiBase) {
      try {
        const res = await fetch(`${apiBase}/api/v1/master-admin/organizations`);
      if (res.ok) {
        const json = (await res.json()) as {
          success: boolean;
          source?: string;
          data?: MartOrgRow[];
        };
        if (json.success && Array.isArray(json.data) && json.data.length > 0) {
          setMarts(json.data);
          setDataSource(json.source === 'supabase' ? 'supabase' : 'server');
          setLoading(false);
          return;
        }
      }
    } catch {
      // Backend server offline — fallback to direct Supabase query
    }
    }

    // 2. Try direct Supabase query
    const sb = getSupabase();
    if (sb) {
      try {
        const [{ data: orgs }, { data: subs }, { data: counters }] = await Promise.all([
          sb.from('organizations').select('id, name, owner_email, contact_phone, city, status, created_at'),
          sb.from('subscriptions').select('org_id, plan, status, trial_ends_at, max_counters'),
          sb.from('counters').select('org_id, is_active'),
        ]);

        if (orgs && orgs.length > 0) {
          const mapped: MartOrgRow[] = orgs.map((org) => {
            const sub = subs?.find((s) => s.org_id === org.id);
            const orgCounters = (counters ?? []).filter((c) => c.org_id === org.id && c.is_active !== false);
            return {
              orgId: org.id,
              name: org.name,
              ownerEmail: (org.owner_email as string) || '—',
              phone: (org.contact_phone as string) || '—',
              city: (org.city as string) || '—',
              plan: (sub?.plan as MartOrgRow['plan']) || 'trial',
              status: (sub?.status as string)?.toUpperCase() || (org.status as string) || 'ACTIVE',
              maxCounters: (sub?.max_counters as number) ?? 1,
              countersCount: orgCounters.length || 1,
              trialEndsAt: (sub?.trial_ends_at as string) || null,
              createdAt: org.created_at as string,
            };
          });
          setMarts(mapped);
          setDataSource('supabase');
          setLoading(false);
          return;
        }
      } catch {
        // Fallback below
      }
    }

    // 3. Local preview fallback if cloud tables not yet seeded
    setMarts([
      {
        orgId: 'org_al_madina',
        name: 'Al-Madina Super Mart',
        ownerEmail: 'owner@almadina.pk',
        phone: '0300-9876543',
        city: 'Lahore',
        plan: 'pro',
        status: 'ACTIVE',
        maxCounters: 5,
        countersCount: 3,
        trialEndsAt: null,
        createdAt: '2026-11-20',
      },
      {
        orgId: 'org_zenthropic_demo',
        name: 'Zenthropic Super Mart',
        ownerEmail: 'mubeen.qazi@gmail.com',
        phone: '0321-0001122',
        city: 'Karachi',
        plan: 'trial',
        status: 'ACTIVE',
        maxCounters: 2,
        countersCount: 1,
        trialEndsAt: new Date(Date.now() + 3 * 86400000).toISOString(),
        createdAt: '2026-11-30',
      },
    ]);
    setDataSource('demo');
    setLoading(false);
  };

  useEffect(() => {
    void loadOrganizations();
  }, []);

  const handleExtendTrial = async (orgId: string, martName: string): Promise<void> => {
    try {
      const res = await fetch(`${apiBase}/api/v1/master-admin/organizations/${orgId}/extend-trial`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ days: 7 }),
      });
      if (res.ok) {
        setActionMsg(`Extended trial by +7 days for ${martName}`);
        await loadOrganizations();
        return;
      }
    } catch {
      // ignore
    }
    setActionMsg(`Backend offline — start server (npm run dev:server) to persist trial extension for ${martName}.`);
  };

  const handleIssueLicense = async (mart: MartOrgRow): Promise<void> => {
    try {
      const normalizedPlan = ['single', 'three_counters', 'six_counters', 'custom'].includes(mart.plan)
        ? mart.plan
        : 'single';
      const res = await fetch(`${apiBase}/api/v1/master-admin/organizations/${mart.orgId}/issue-license`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan: normalizedPlan,
          maxCounters: mart.maxCounters || 1,
          durationDays: 365,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { data?: { licenseKey?: string } };
        if (json.data?.licenseKey) {
          setIssuedKey({ orgName: mart.name, key: json.data.licenseKey });
          setActionMsg(`Issued tamper-proof enterprise key for ${mart.name}.`);
          return;
        }
      }
    } catch {
      // ignore
    }
    setActionMsg(`Start backend server (npm run dev:server) to issue signed license keys.`);
  };

  const handleRevoke = async (mart: MartOrgRow): Promise<void> => {
    try {
      const res = await fetch(`${apiBase}/api/v1/master-admin/organizations/${mart.orgId}/revoke`, {
        method: 'POST',
      });
      if (res.ok) {
        setActionMsg(`Suspended ${mart.name} and revoked active license.`);
        await loadOrganizations();
        return;
      }
    } catch {
      // ignore
    }
    setActionMsg(`Start backend server (npm run dev:server) to revoke ${mart.name}.`);
  };

  const handleUpdatePlan = async (
    orgId: string,
    martName: string,
    plan: MartOrgRow['plan'],
    maxCounters: number
  ): Promise<void> => {
    try {
      const res = await fetch(`${apiBase}/api/v1/master-admin/organizations/${orgId}/plan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan, maxCounters, status: 'active' }),
      });
      if (res.ok) {
        setActionMsg(`Updated ${martName} to ${plan.toUpperCase()} (${maxCounters} counters).`);
        await loadOrganizations();
        return;
      }
    } catch {
      // ignore
    }
    setMarts((prev) =>
      prev.map((m) => (m.orgId === orgId ? { ...m, plan, maxCounters } : m))
    );
    setActionMsg(`Preview updated ${martName} to ${plan.toUpperCase()} (${maxCounters} counters).`);
  };

  const filtered = marts.filter((m) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      m.name.toLowerCase().includes(q) ||
      m.ownerEmail.toLowerCase().includes(q) ||
      m.city.toLowerCase().includes(q);
    const matchesCounter =
      counterFilter === 'all' ||
      (counterFilter === 'multi' && m.countersCount > 1) ||
      (counterFilter === 'single' && m.countersCount <= 1);
    const matchesPlan = planFilter === 'all' || m.plan === planFilter;
    return matchesSearch && matchesCounter && matchesPlan;
  });

  const totalMarts = marts.length;
  const multiCounterMarts = marts.filter((m) => m.countersCount > 1).length;
  const singleCounterMarts = marts.filter((m) => m.countersCount <= 1).length;
  const totalCounters = marts.reduce((sum, m) => sum + m.countersCount, 0);

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-slate-950 shadow-lg shadow-amber-500/20">
            <Crown className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900 dark:text-white tracking-tight">
              Zenthropic Master Admin Panel
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Monitor all MartPOS tenants, single vs multi-counter deployments, and subscription plans
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            Source: {dataSource.toUpperCase()}
          </span>
          <button
            onClick={() => void loadOrganizations()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition shadow-sm"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {actionMsg && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-xs font-medium">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{actionMsg}</span>
        </div>
      )}

      {issuedKey && (
        <div className="card p-4 border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <KeyRound className="h-4 w-4 text-amber-500" />
              Enterprise License Key Issued for {issuedKey.orgName}
            </div>
            <code className="block mt-1 text-[11px] font-mono text-slate-700 dark:text-amber-300 break-all">
              {issuedKey.key}
            </code>
          </div>
          <button
            onClick={() => {
              void navigator.clipboard.writeText(issuedKey.key);
              setActionMsg('License key copied to clipboard.');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold shrink-0"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy Key
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Registered Marts</p>
            <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{totalMarts}</p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
            <Building2 className="h-5 w-5" />
          </div>
        </div>

        <div className="card p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Multi-Counter Marts</p>
            <p className="text-2xl font-black text-cyan-600 dark:text-cyan-400 mt-1">{multiCounterMarts}</p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-cyan-500/10 text-cyan-500 flex items-center justify-center">
            <Layers className="h-5 w-5" />
          </div>
        </div>

        <div className="card p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Single-Counter Marts</p>
            <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{singleCounterMarts}</p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-slate-500/10 text-slate-500 flex items-center justify-center">
            <Monitor className="h-5 w-5" />
          </div>
        </div>

        <div className="card p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Active Counters</p>
            <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">{totalCounters}</p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
            <CheckCircle2 className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="card p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search mart name, owner email, or city..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={counterFilter}
            onChange={(e) => setCounterFilter(e.target.value as 'all' | 'multi' | 'single')}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
          >
            <option value="all">All Counter Modes</option>
            <option value="multi">Multi-Counter Only (&gt;1)</option>
            <option value="single">Single-Counter Only (1)</option>
          </select>

          <select
            value={planFilter}
            onChange={(e) => setPlanFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
          >
            <option value="all">All Plans</option>
            <option value="single">Single Counter</option>
            <option value="three_counters">3 Counters</option>
            <option value="six_counters">6 Counters</option>
            <option value="custom">Custom (8+)</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-4">Mart / Organization</th>
                <th className="py-3.5 px-4">Owner Contact</th>
                <th className="py-3.5 px-4">Package / Plan</th>
                <th className="py-3.5 px-4">Counters</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    <AlertCircle className="h-6 w-6 mx-auto mb-2 opacity-50" />
                    No matching marts found.
                  </td>
                </tr>
              ) : (
                filtered.map((mart) => (
                  <tr key={mart.orgId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition">
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900 dark:text-white">{mart.name}</div>
                      <div className="text-[11px] text-slate-500">{mart.city} · ID: {mart.orgId.slice(0, 12)}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="text-slate-800 dark:text-slate-200 font-medium">{mart.ownerEmail}</div>
                      <div className="text-[11px] text-slate-500">{mart.phone}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase border ${
                          PLAN_BADGE_STYLES[mart.plan] || PLAN_BADGE_STYLES.trial
                        }`}
                      >
                        {mart.plan}
                      </span>
                      {mart.trialEndsAt && (
                        <div className="text-[10px] text-slate-500 mt-1">
                          Ends {new Date(mart.trialEndsAt).toLocaleDateString()}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                            mart.countersCount > 1
                              ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {mart.countersCount > 1 ? `Multi (${mart.countersCount})` : 'Single (1)'}
                        </span>
                        <span className="text-[11px] text-slate-400">/ {mart.maxCounters} max</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        {mart.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-1.5">
                      <button
                        onClick={() => void handleIssueLicense(mart)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold transition"
                        title="Issue Signed Enterprise License Key"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        Issue Key
                      </button>
                      <button
                        onClick={() => void handleExtendTrial(mart.orgId, mart.name)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold transition"
                        title="Extend Trial by 7 Days"
                      >
                        <CalendarPlus className="h-3.5 w-3.5 text-amber-500" />
                        +7d
                      </button>
                      <button
                        onClick={() => void handleRevoke(mart)}
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-[11px] font-semibold transition"
                        title="Suspend Organization & Revoke License"
                      >
                        <Ban className="h-3.5 w-3.5" />
                      </button>
                      <select
                        value={mart.plan}
                        onChange={(e) => {
                          const p = e.target.value as MartOrgRow['plan'];
                          const maxC = p === 'custom' ? 8 : p === 'six_counters' ? 6 : p === 'three_counters' ? 3 : 1;
                          void handleUpdatePlan(mart.orgId, mart.name, p, maxC);
                        }}
                        className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold"
                      >
                        <option value="single">Single (1)</option>
                        <option value="three_counters">Growth (3)</option>
                        <option value="six_counters">SuperMart (6)</option>
                        <option value="custom">Custom (8+)</option>
                      </select>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
