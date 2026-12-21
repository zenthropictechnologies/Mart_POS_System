import React, { useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import {
  Building2,
  Crown,
  Monitor,
  Layers,
  RefreshCw,
  Search,
  KeyRound,
  CalendarPlus,
  Ban,
  CheckCircle2,
  Copy,
  Sun,
  Moon,
  Lock,
  LogOut,
  ShieldCheck,
  Users,
  Eye,
  X,
  RotateCw,
  CreditCard,
  Download,
  ChevronDown,
  ChevronRight,
  Database,
  Bell,
  Megaphone,
  Receipt,
  PowerOff,
} from 'lucide-react';
import { MASTER_NAV_GROUPS, type SubModuleId } from './config/navigation';

const ENVS = {
  uat: {
    label: 'UAT (Testing)',
    url: 'https://vnldxcoskjjlvgsrzobc.supabase.co',
    anon: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZubGR4Y29za2pqbHZnc3J6b2JjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyODA5ODEsImV4cCI6MjExMTg1Njk4MX0.z_PWMjrUqFLJH9q1t3PqTt7iasIXqTqlVwRbUPP90Ao',
  },
  prd: {
    label: 'PRD (Live Users)',
    url: 'https://qgjlslimzuwhltuyjdya.supabase.co',
    anon: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFnamxzbGltenV3aGx0dXlqZHlhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1NDA4MTIsImV4cCI6MjExMjExNjgxMn0.zVnLzWKm2X4NSzv7QIUgPq5Yy2hXZCh4Novgv5q5_L4',
  },
} as const;

interface StaffRow {
  id: string;
  org_id: string;
  username: string;
  full_name: string;
  role: string;
  is_active: boolean;
  last_login_at: string | null;
}

interface ProductSkuRow {
  id: string;
  org_id: string;
  name: string;
  barcode: string;
  selling_price_minor: number;
  stock_quantity: number;
  is_active: boolean;
}

interface SaleRow {
  id: string;
  org_id: string;
  counter_code: string;
  invoice_number: string;
  grand_total_minor: number;
  tender_type: string;
  created_at: string;
}

interface MartRow {
  orgId: string;
  name: string;
  ownerEmail: string;
  phone: string;
  city: string;
  productSlug: string;
  plan: string;
  status: string;
  maxCounters: number;
  countersCount: number;
  usersCount: number;
  staff: StaffRow[];
  trialEndsAt: string | null;
  createdAt: string;
  productsCount: number;
  salesCount: number;
  revenueMinor: number;
}

interface CounterRow {
  id: string;
  org_id: string;
  counter_code: string;
  counter_name: string;
  counter_type: string;
  is_active: boolean;
  last_heartbeat: string;
}

interface AuditEntry {
  id: string;
  timestamp: string;
  orgId: string;
  orgName: string;
  actor: string;
  actorRole: string;
  action: string;
  clientType: string;
  details: string;
}

interface ComplaintRow {
  id: string;
  org_name: string | null;
  reporter_name: string;
  reporter_email: string;
  reporter_role: string | null;
  category: string;
  subject: string;
  description: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  created_at: string;
}

const MASTER_DEFAULT_ACTOR = 'mubeen.admin';

const PRODUCT_CATALOG = [
  { slug: 'mart_pos', name: 'MartPOS — Retail & Mart', status: 'LIVE (PRD + UAT)' },
  { slug: 'school_iq', name: 'SchoolIQ — Education ERP', status: 'COMING SOON' },
  { slug: 'hr_edge', name: 'HREdge — HR & Payroll', status: 'COMING SOON' },
  { slug: 'warehouse_os', name: 'WarehouseOS — Logistics WMS', status: 'UAT STAGING' },
  { slug: 'ledger_x', name: 'LedgerX — Accounting & Finance', status: 'COMING SOON' },
  { slug: 'dine_os', name: 'DineOS — Restaurant POS', status: 'COMING SOON' },
];

const PLAN_PRICING: Array<{ id: string; name: string; counters: string; monthly: number; yearly: number }> = [
  { id: 'free_trial', name: '7-Day Free Trial', counters: '1 Counter', monthly: 0, yearly: 0 },
  { id: 'offline_single', name: 'Offline Desktop Only', counters: '1 Counter (SQLite)', monthly: 5000, yearly: 50000 },
  { id: 'single', name: 'Single Counter', counters: '1 Counter', monthly: 10000, yearly: 100000 },
  { id: 'three_counters', name: 'Growth', counters: '3 Counters', monthly: 20000, yearly: 220000 },
  { id: 'six_counters', name: 'SuperMart', counters: '6 Counters', monthly: 35000, yearly: 400000 },
  { id: 'custom', name: 'Enterprise Custom', counters: '8+ Counters (Unlimited)', monthly: 45000, yearly: 500000 },
];

const PLAN_MONTHLY_PKR: Record<string, number> = Object.fromEntries(
  PLAN_PRICING.map((p) => [p.id, p.monthly]),
);

const PRODUCT_LABELS: Record<string, string> = Object.fromEntries(
  PRODUCT_CATALOG.map((p) => [p.slug, p.name.split(' — ')[0]!]),
);

function randomCaptchaCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 5; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function App(): React.JSX.Element {
  const [sessionUser, setSessionUser] = useState<string | null>(() => {
    const u = sessionStorage.getItem('zent_master_user');
    const t = sessionStorage.getItem('zent_master_token');
    return u && t ? u : null;
  });
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [captchaTarget, setCaptchaTarget] = useState(() => randomCaptchaCode());
  const [captchaInput, setCaptchaInput] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [env, setEnv] = useState<'uat' | 'prd'>('uat');
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    dashboard: true,
    orgs: true,
    licensing: false,
    billing: false,
    terminals: false,
    users: false,
    telemetry: false,
    audit: false,
    env: false,
  });
  const [activeSub, setActiveSub] = useState<SubModuleId>('exec_kpis');

  const [marts, setMarts] = useState<MartRow[]>([]);
  const [allCounters, setAllCounters] = useState<CounterRow[]>([]);
  const [allStaff, setAllStaff] = useState<StaffRow[]>([]);
  const [allProducts, setAllProducts] = useState<ProductSkuRow[]>([]);
  const [allSales, setAllSales] = useState<SaleRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [complaints, setComplaints] = useState<ComplaintRow[]>([]);
  const [envStats, setEnvStats] = useState({ uatOrgs: 0, prdOrgs: 0, uatStaff: 0, prdStaff: 0 });

  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [productFilter, setProductFilter] = useState<string>('all');
  const [planFilter, setPlanFilter] = useState<string>('all');
  const [counterFilter, setCounterFilter] = useState<'all' | 'multi' | 'single'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ACTIVE' | 'SUSPENDED'>('all');

  const [staffRoleFilter, setStaffRoleFilter] = useState<string>('all');
  const [staffOrgFilter, setStaffOrgFilter] = useState<string>('all');
  const [staffSearch, setStaffSearch] = useState<string>('');

  const [auditOrgFilter, setAuditOrgFilter] = useState<string>('all');
  const [auditActionFilter, setAuditActionFilter] = useState<string>('all');
  const [auditClientFilter, setAuditClientFilter] = useState<string>('all');
  const [auditSearch, setAuditSearch] = useState<string>('');

  // Forms
  const [newOrgName, setNewOrgName] = useState('');
  const [newOwnerEmail, setNewOwnerEmail] = useState('');
  const [newOwnerPhone, setNewOwnerPhone] = useState('');
  const [newCity, setNewCity] = useState('Hyderabad, Sindh');
  const [newProduct, setNewProduct] = useState('mart_pos');
  const [newPlan, setNewPlan] = useState('single');
  const [newCounters, setNewCounters] = useState(1);

  const [licOrgId, setLicOrgId] = useState('');
  const [licDays, setLicDays] = useState(365);
  const [licMachine, setLicMachine] = useState('');
  const [verifyKeyInput, setVerifyKeyInput] = useState('');
  const [verifyKeyResult, setVerifyKeyResult] = useState<string | null>(null);

  const [provOrgId, setProvOrgId] = useState('');
  const [provCode, setProvCode] = useState('counter-2');
  const [provName, setProvName] = useState('Counter 2 (Express)');
  const [provType, setProvType] = useState<'desktop' | 'web'>('desktop');

  const [addStaffOrgId, setAddStaffOrgId] = useState('');
  const [addStaffName, setAddStaffName] = useState('');
  const [addStaffUser, setAddStaffUser] = useState('');
  const [addStaffRole, setAddStaffRole] = useState('cashier');

  const [selectedMart, setSelectedMart] = useState<MartRow | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [issuedKey, setIssuedKey] = useState<{ orgName: string; key: string } | null>(null);
  const [broadcastText, setBroadcastText] = useState('');
  const [actionDays, setActionDays] = useState<number>(30);

  const isLight = theme === 'light';
  const apiBase = (import.meta.env.VITE_API_URL || '').trim();

  const recordAudit = async (
    action: string,
    orgName: string,
    details: string,
    orgId?: string,
  ): Promise<void> => {
    const cfg = ENVS[env];
    const sb = createClient(cfg.url, cfg.anon);
    const actor = sessionUser || loginUser || MASTER_DEFAULT_ACTOR;
    await sb.from('audit_logs').insert({
      org_id: orgId ?? null,
      org_name: orgName,
      actor,
      actor_role: 'master_admin',
      action,
      details,
      client_type: 'master_admin',
    });
    setAuditLogs((prev) => [
      {
        id: `aud_${Date.now()}`,
        timestamp: new Date().toISOString(),
        orgId: orgId || '',
        orgName,
        actor,
        actorRole: 'master_admin',
        action,
        clientType: 'master_admin',
        details,
      },
      ...prev,
    ]);
  };

  const loadData = async (): Promise<void> => {
    setLoading(true);
    setMessage(null);
    const cfg = ENVS[env];
    const sb = createClient(cfg.url, cfg.anon);

    try {
      const [
        { data: orgs },
        { data: subs },
        { data: counters },
        { data: staff },
        { data: products },
        { data: sales },
        { data: logs },
        { data: compRows },
      ] = await Promise.all([
        sb.from('organizations').select('id, name, owner_email, contact_phone, city, status, created_at'),
        sb.from('subscriptions').select('org_id, system_slug, plan, status, trial_ends_at, max_counters'),
        sb.from('counters').select('*'),
        sb.from('org_staff').select('*'),
        sb.from('cloud_products').select('id, org_id, name, barcode, selling_price_minor, stock_quantity, is_active').limit(200),
        sb.from('cloud_sales').select('id, org_id, counter_code, invoice_number, grand_total_minor, tender_type, created_at').order('created_at', { ascending: false }).limit(200),
        sb.from('audit_logs').select('*').neq('action', 'WEB_ORG_SNAPSHOT').order('created_at', { ascending: false }).limit(300),
        sb.from('complaints').select('*').order('created_at', { ascending: false }).limit(200),
      ]);

      const staffList = (staff as StaffRow[]) ?? [];
      const prodList = (products as ProductSkuRow[]) ?? [];
      const saleList = (sales as SaleRow[]) ?? [];

      const rows: MartRow[] = (orgs ?? []).map((o) => {
        const sub = subs?.find((s) => s.org_id === o.id);
        const orgC = (counters ?? []).filter((c) => c.org_id === o.id && c.is_active !== false);
        const orgStaff = staffList.filter((st) => st.org_id === o.id);
        const orgP = prodList.filter((p) => p.org_id === o.id);
        const orgS = saleList.filter((s) => s.org_id === o.id);
        const rev = orgS.reduce((sum, s) => sum + Number(s.grand_total_minor || 0), 0);
        return {
          orgId: String(o.id),
          name: String(o.name),
          ownerEmail: String(o.owner_email || '—'),
          phone: String(o.contact_phone || '—'),
          city: String(o.city || '—'),
          productSlug: String(sub?.system_slug || 'mart_pos'),
          plan: String(sub?.plan || 'free_trial'),
          status:
            o.status === 'SUSPENDED'
              ? 'SUSPENDED'
              : String(sub?.status || o.status || 'ACTIVE').toUpperCase(),
          maxCounters: Number(sub?.max_counters ?? 1),
          countersCount: orgC.length || 1,
          usersCount: orgStaff.length || 1,
          staff: orgStaff,
          trialEndsAt: (sub?.trial_ends_at as string | null) ?? null,
          createdAt: String(o.created_at || ''),
          productsCount: orgP.length,
          salesCount: orgS.length,
          revenueMinor: rev,
        };
      });

      setMarts(rows);
      setAllCounters((counters as CounterRow[]) ?? []);
      setAllStaff(staffList);
      setAllProducts(prodList);
      setAllSales(saleList);
      if (rows.length > 0 && !licOrgId) {
        setLicOrgId(rows[0]!.orgId);
        setProvOrgId(rows[0]!.orgId);
        setAddStaffOrgId(rows[0]!.orgId);
      }

      const mappedLogs: AuditEntry[] = (logs ?? []).map((l) => ({
        id: String(l.id),
        timestamp: String(l.created_at || ''),
        orgId: String(l.org_id || ''),
        orgName: String(l.org_name || 'System'),
        actor: String(l.actor || '—'),
        actorRole: String(l.actor_role || '—'),
        action: String(l.action || 'EVENT'),
        clientType: String(l.client_type || 'web'),
        details: String(l.details || ''),
      }));
      setAuditLogs(mappedLogs);
      setComplaints((compRows as ComplaintRow[]) ?? []);

      const uatSb = createClient(ENVS.uat.url, ENVS.uat.anon);
      const prdSb = createClient(ENVS.prd.url, ENVS.prd.anon);
      const [{ count: uO }, { count: pO }, { count: uS }, { count: pS }] = await Promise.all([
        uatSb.from('organizations').select('id', { count: 'exact', head: true }),
        prdSb.from('organizations').select('id', { count: 'exact', head: true }),
        uatSb.from('org_staff').select('id', { count: 'exact', head: true }),
        prdSb.from('org_staff').select('id', { count: 'exact', head: true }),
      ]);
      setEnvStats({ uatOrgs: uO ?? 0, prdOrgs: pO ?? 0, uatStaff: uS ?? 0, prdStaff: pS ?? 0 });
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to load organizations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (sessionUser) {
      void loadData();
    }
  }, [sessionUser, env]);

  useEffect(() => {
    const token = sessionStorage.getItem('zent_master_token');
    if (!sessionUser || !token) return;
    void fetch('/api/master-login', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => {
        if (r.status === 401) {
          sessionStorage.removeItem('zent_master_user');
          sessionStorage.removeItem('zent_master_token');
          setSessionUser(null);
        }
      })
      .catch(() => {
        // Offline / local dev fallback
      });
  }, [sessionUser]);

  const handleLogin = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setAuthError(null);
    if (captchaInput.trim().toLowerCase() !== captchaTarget.toLowerCase()) {
      setAuthError('Invalid Security Code. Please re-enter the characters shown.');
      setCaptchaTarget(randomCaptchaCode());
      setCaptchaInput('');
      return;
    }

    try {
      const resp = await fetch('/api/master-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: loginUser.trim(),
          password: loginPass,
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; user?: string; token?: string; error?: string };
      if (!resp.ok || !data.ok || !data.token) {
        setAuthError(data.error || 'Invalid User Name or Password.');
        setCaptchaTarget(randomCaptchaCode());
        setCaptchaInput('');
        return;
      }

      const resolvedUser = data.user || loginUser.trim();
      sessionStorage.setItem('zent_master_user', resolvedUser);
      sessionStorage.setItem('zent_master_token', data.token);
      if (rememberMe) localStorage.setItem('zent_master_remember_user', resolvedUser);
      setSessionUser(resolvedUser);
      void recordAudit('ADMIN_LOGIN', 'Master Console', `Logged in (${env.toUpperCase()})`);
    } catch {
      setAuthError('Authentication server unreachable. Please try again.');
      setCaptchaTarget(randomCaptchaCode());
      setCaptchaInput('');
    }
  };

  const handleCreateOrg = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const cfg = ENVS[env];
    const sb = createClient(cfg.url, cfg.anon);
    const { data: orgRow, error } = await sb
      .from('organizations')
      .insert({
        name: newOrgName.trim(),
        owner_email: newOwnerEmail.trim().toLowerCase(),
        contact_phone: newOwnerPhone.trim() || null,
        city: newCity.trim() || null,
        status: 'ACTIVE',
      })
      .select('id')
      .single();

    if (error || !orgRow) {
      setMessage(error?.message || 'Failed to create organization.');
      return;
    }

    const orgId = String(orgRow.id);
    await Promise.all([
      sb.from('subscriptions').insert({
        org_id: orgId,
        system_slug: newProduct,
        plan: newPlan,
        status: 'active',
        max_counters: newCounters,
      }),
      sb.from('counters').insert({
        org_id: orgId,
        counter_code: 'counter-1',
        counter_name: 'Counter 1 (Main)',
        counter_type: newPlan === 'offline_single' ? 'desktop' : 'web',
        is_active: true,
      }),
      sb.from('org_staff').insert({
        org_id: orgId,
        username: newOwnerEmail.trim().toLowerCase(),
        full_name: `${newOrgName.trim()} Admin`,
        role: 'admin',
        is_active: true,
      }),
    ]);

    await recordAudit('ORG_ONBOARDED', newOrgName.trim(), `Product=${newProduct}, Plan=${newPlan}, Counters=${newCounters}`, orgId);
    setNewOrgName('');
    setNewOwnerEmail('');
    setNewOwnerPhone('');
    setMessage(`Onboarded ${newOrgName.trim()} into ${env.toUpperCase()}.`);
    setActiveSub('org_directory');
    await loadData();
  };

  const handleIssueKey = async (mart: MartRow, days = 365, machine?: string): Promise<void> => {
    try {
      const res = await fetch(`${apiBase}/api/v1/master-admin/organizations/${mart.orgId}/issue-license`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan: ['single', 'three_counters', 'six_counters', 'custom'].includes(mart.plan) ? mart.plan : 'single',
          maxCounters: mart.maxCounters || 1,
          durationDays: days,
          machineCode: machine || undefined,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { data?: { licenseKey?: string } };
        if (json.data?.licenseKey) {
          setIssuedKey({ orgName: mart.name, key: json.data.licenseKey });
          setMessage(`Issued signed enterprise license key for ${mart.name}.`);
          await recordAudit('LICENSE_ISSUED', mart.name, `Plan=${mart.plan}, Days=${days}`, mart.orgId);
          return;
        }
      }
    } catch {
      // Fallback
    }
    const expiresIso = new Date(Date.now() + days * 86400000).toISOString();
    const token = sessionStorage.getItem('zent_master_token') || '';
    const signRes = await fetch('/api/sign-license', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        payload: {
          orgId: mart.orgId,
          plan: mart.plan,
          maxCounters: mart.maxCounters,
          machineCode: machine || undefined,
          expiresAt: expiresIso,
        },
      }),
    });
    const signData = (await signRes.json()) as { licenseKey?: string; error?: string };
    if (!signRes.ok || !signData.licenseKey) {
      setMessage(signData.error || 'Failed to sign enterprise license key.');
      return;
    }
    const key = signData.licenseKey;
    const cfg = ENVS[env];
    const sb = createClient(cfg.url, cfg.anon);
    await sb.from('subscriptions').upsert(
      {
        org_id: mart.orgId,
        system_slug: mart.productSlug || 'mart_pos',
        plan: mart.plan || 'single',
        max_counters: mart.maxCounters || 1,
        license_key: key,
        expires_at: expiresIso,
        trial_ends_at: expiresIso,
        status: 'active',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'org_id' },
    );
    setIssuedKey({ orgName: mart.name, key });
    setMessage(`License key generated & synced for ${mart.name} (${days} days).`);
    await recordAudit('LICENSE_ISSUED', mart.name, `Plan=${mart.plan}, Days=${days}`, mart.orgId);
    await loadData();
  };

  const handleVerifyKey = (): void => {
    const parts = verifyKeyInput.trim().split('.');
    if (parts.length !== 3 || parts[0] !== 'ZENT') {
      setVerifyKeyResult('Invalid key format. Expected ZENT.<payload>.<signature>');
      return;
    }
    try {
      const decoded = JSON.parse(atob(parts[1]!)) as Record<string, unknown>;
      setVerifyKeyResult(JSON.stringify(decoded, null, 2));
    } catch {
      setVerifyKeyResult('Corrupted base64 payload.');
    }
  };

  const handlePlanChange = async (
    mart: MartRow,
    plan: string,
    maxCounters: number,
    days = actionDays,
  ): Promise<void> => {
    const cfg = ENVS[env];
    const sb = createClient(cfg.url, cfg.anon);
    const effectiveDays = Math.max(1, Number(days || (plan === 'free_trial' ? 7 : 30)));
    const expiresIso = new Date(Date.now() + effectiveDays * 86400000).toISOString();

    let issuedLicense: string | null = null;
    if (plan !== 'free_trial') {
      const token = sessionStorage.getItem('zent_master_token') || '';
      const signRes = await fetch('/api/sign-license', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          payload: {
            orgId: mart.orgId,
            plan,
            maxCounters,
            expiresAt: expiresIso,
          },
        }),
      });
      const signData = (await signRes.json()) as { licenseKey?: string; error?: string };
      if (!signRes.ok || !signData.licenseKey) {
        setMessage(signData.error || 'Failed to sign enterprise license key.');
        return;
      }
      issuedLicense = signData.licenseKey;
    }

    const { error } = await sb.from('subscriptions').upsert(
      {
        org_id: mart.orgId,
        system_slug: mart.productSlug || 'mart_pos',
        plan,
        max_counters: maxCounters,
        license_key: issuedLicense,
        expires_at: expiresIso,
        trial_ends_at: expiresIso,
        status: 'active',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'org_id' },
    );
    if (error) {
      setMessage(`Failed to update plan: ${error.message}`);
      return;
    }
    if (issuedLicense) {
      setIssuedKey({ orgName: mart.name, key: issuedLicense });
    }
    setMessage(
      `Updated ${mart.name} to ${plan} (${maxCounters} counter${maxCounters > 1 ? 's' : ''}) for ${effectiveDays} days (until ${new Date(expiresIso).toLocaleDateString()}).`,
    );
    await recordAudit(
      'PLAN_UPDATED',
      mart.name,
      `New Plan=${plan}, MaxCounters=${maxCounters}, Days=${effectiveDays}, Expires=${expiresIso.slice(0, 10)}`,
      mart.orgId,
    );
    await loadData();
  };

  const handleExtendTrial = async (mart: MartRow, days = 7): Promise<void> => {
    const cfg = ENVS[env];
    const sb = createClient(cfg.url, cfg.anon);
    const baseMs = mart.trialEndsAt ? Math.max(Date.now(), new Date(mart.trialEndsAt).getTime()) : Date.now();
    const nextEnd = new Date(baseMs + days * 86400000).toISOString();
    const { error } = await sb.from('subscriptions').upsert(
      {
        org_id: mart.orgId,
        system_slug: mart.productSlug || 'mart_pos',
        plan: mart.plan || 'free_trial',
        max_counters: mart.maxCounters || 1,
        trial_ends_at: nextEnd,
        expires_at: nextEnd,
        status: 'active',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'org_id' },
    );
    if (error) {
      setMessage(`Failed to extend trial: ${error.message}`);
      return;
    }
    setMessage(`Extended subscription/trial by +${days} days for ${mart.name} (until ${new Date(nextEnd).toLocaleDateString()}).`);
    await recordAudit('TRIAL_EXTENDED', mart.name, `+${days} days extension (until ${new Date(nextEnd).toLocaleDateString()})`, mart.orgId);
    await loadData();
  };

  const handleSuspend = async (mart: MartRow): Promise<void> => {
    const cfg = ENVS[env];
    const sb = createClient(cfg.url, cfg.anon);
    const nextStatus = mart.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
    await sb.from('organizations').update({ status: nextStatus }).eq('id', mart.orgId);
    await sb
      .from('subscriptions')
      .update({ status: nextStatus === 'SUSPENDED' ? 'cancelled' : 'active' })
      .eq('org_id', mart.orgId);
    setMessage(`${mart.name} is now ${nextStatus}.`);
    await recordAudit(
      nextStatus === 'SUSPENDED' ? 'LICENSE_REVOKED' : 'ORG_REACTIVATED',
      mart.name,
      `Status -> ${nextStatus}`,
      mart.orgId,
    );
    await loadData();
  };

  const handleForceLogoutOrg = async (mart: MartRow): Promise<void> => {
    const cfg = ENVS[env];
    const sb = createClient(cfg.url, cfg.anon);
    await sb.from('active_sessions').delete().eq('org_id', mart.orgId);
    setMessage(`All active sessions cleared for ${mart.name}. Users will re-authenticate on next action.`);
    await recordAudit('FORCE_LOGOUT_ORG', mart.name, 'Cleared all active_sessions', mart.orgId);
    await loadData();
  };

  const handleDownloadInvoice = (mart: MartRow): void => {
    const monthlyRate = PLAN_MONTHLY_PKR[mart.plan] ?? 0;
    const planLabel = PLAN_PRICING.find((p) => p.id === mart.plan)?.name || mart.plan;
    const invNo = `INV-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${mart.orgId.slice(0, 6).toUpperCase()}`;
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${invNo}</title><style>body{font-family:Segoe UI,Arial,sans-serif;padding:40px;color:#0f172a;max-width:720px;margin:auto}h1{margin:0;color:#d97706}table{width:100%;border-collapse:collapse;margin-top:24px}th,td{border:1px solid #cbd5e1;padding:10px;text-align:left;font-size:13px}th{background:#f8fafc}</style></head><body><h1>Zenthropic Technologies</h1><p>Hyderabad, Sindh, Pakistan · zenthropic.noreply@gmail.com</p><hr><h2>Subscription Invoice: ${invNo}</h2><p><strong>Organization:</strong> ${mart.name}<br><strong>Owner Email:</strong> ${mart.ownerEmail}<br><strong>Date:</strong> ${new Date().toLocaleDateString()}<br><strong>Status:</strong> ${mart.status}</p><table><thead><tr><th>Product</th><th>Plan</th><th>Counters</th><th>Amount (PKR)</th></tr></thead><tbody><tr><td>${PRODUCT_LABELS[mart.productSlug] || mart.productSlug}</td><td>${planLabel}</td><td>${mart.maxCounters}</td><td>Rs. ${monthlyRate.toLocaleString()}</td></tr></tbody></table><p style="margin-top:24px;font-size:12px;color:#64748b">Free Payment Rails: NayaPay / SBP Raast QR (Account Title: Mubeen Illahi)</p></body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${invNo}_${mart.name.replace(/\s+/g, '_')}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePublishBroadcast = async (clear = false): Promise<void> => {
    const text = clear ? '' : broadcastText.trim();
    if (!clear && !text) return;
    await recordAudit('GLOBAL_BROADCAST', 'All Organizations', clear ? '__CLEAR__' : text);
    setMessage(clear ? 'Global broadcast cleared.' : `Broadcast published to all active MartPOS users: "${text}"`);
    if (!clear) setBroadcastText('');
  };

  const handlePaymentDecision = async (
    orgId: string | undefined,
    orgName: string,
    tid: string,
    expectedAmountPkr: number,
    decision: 'PAYMENT_VERIFIED' | 'PAYMENT_UNDERPAID' | 'PAYMENT_REJECTED',
  ): Promise<void> => {
    const cfg = ENVS[env];
    const sb = createClient(cfg.url, cfg.anon);
    if (orgId) {
      const nextStatus = decision === 'PAYMENT_VERIFIED' ? 'ACTIVE' : 'SUSPENDED';
      await Promise.all([
        sb.from('organizations').update({ status: nextStatus }).eq('id', orgId),
        sb
          .from('subscriptions')
          .update({ status: decision === 'PAYMENT_VERIFIED' ? 'active' : 'cancelled' })
          .eq('org_id', orgId),
      ]);
    }
    const details =
      decision === 'PAYMENT_VERIFIED'
        ? `Approved TID=${tid} for PKR ${expectedAmountPkr.toLocaleString()}`
        : decision === 'PAYMENT_UNDERPAID'
          ? `TID=${tid} was underpaid (Expected PKR ${expectedAmountPkr.toLocaleString()}). Account suspended until balance paid.`
          : `TID=${tid} rejected as invalid/fraudulent.`;
    await recordAudit(decision, orgName, details, orgId);
    setMessage(`${orgName}: ${details}`);
    await loadData();
  };

  const handleProvisionCounter = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!provOrgId) return;
    const cfg = ENVS[env];
    const sb = createClient(cfg.url, cfg.anon);
    await sb.from('counters').upsert(
      {
        org_id: provOrgId,
        counter_code: provCode.trim(),
        counter_name: provName.trim(),
        counter_type: provType,
        is_active: true,
        last_heartbeat: new Date().toISOString(),
      },
      { onConflict: 'org_id,counter_code' },
    );
    const org = marts.find((m) => m.orgId === provOrgId);
    await recordAudit('COUNTER_PROVISIONED', org?.name || provOrgId, `${provCode} (${provType})`, provOrgId);
    setMessage(`Provisioned ${provCode} for ${org?.name || provOrgId}.`);
    setActiveSub('term_list');
    await loadData();
  };

  const handleAddStaff = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!addStaffOrgId) return;
    const cfg = ENVS[env];
    const sb = createClient(cfg.url, cfg.anon);
    await sb.from('org_staff').upsert(
      {
        org_id: addStaffOrgId,
        username: addStaffUser.trim().toLowerCase(),
        full_name: addStaffName.trim(),
        role: addStaffRole,
        is_active: true,
      },
      { onConflict: 'org_id,username' },
    );
    const org = marts.find((m) => m.orgId === addStaffOrgId);
    await recordAudit('STAFF_USER_CREATED', org?.name || addStaffOrgId, `${addStaffUser} (${addStaffRole})`, addStaffOrgId);
    setAddStaffName('');
    setAddStaffUser('');
    setMessage(`Added ${addStaffUser} (${addStaffRole}) to ${org?.name || addStaffOrgId}.`);
    setActiveSub('usr_directory');
    await loadData();
  };

  const exportAuditCsv = (): void => {
    const header = 'Timestamp,Organization,Actor,Role,Action,Client,Details\n';
    const rows = filteredAudits
      .map((a) =>
        [a.timestamp, a.orgName, a.actor, a.actorRole, a.action, a.clientType, a.details]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(','),
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zenthropic_audit_${env}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredOrgs = useMemo(
    () =>
      marts.filter((m) => {
        const q = search.trim().toLowerCase();
        const matchQ =
          !q ||
          m.name.toLowerCase().includes(q) ||
          m.ownerEmail.toLowerCase().includes(q) ||
          m.city.toLowerCase().includes(q);
        const matchProd = productFilter === 'all' || m.productSlug === productFilter;
        const matchPlan = planFilter === 'all' || m.plan === planFilter;
        const matchStatus = statusFilter === 'all' || m.status === statusFilter;
        const matchC =
          counterFilter === 'all' ||
          (counterFilter === 'multi' && m.countersCount > 1) ||
          (counterFilter === 'single' && m.countersCount <= 1);
        return matchQ && matchProd && matchPlan && matchStatus && matchC;
      }),
    [marts, search, productFilter, planFilter, statusFilter, counterFilter],
  );

  const hasStaffFilter =
    staffOrgFilter !== 'all' || staffRoleFilter !== 'all' || staffSearch.trim().length > 0;

  const filteredStaff = useMemo(() => {
    if (!hasStaffFilter) return [];
    const q = staffSearch.trim().toLowerCase();
    return allStaff.filter((s) => {
      const matchRole = staffRoleFilter === 'all' || s.role === staffRoleFilter;
      const matchOrg = staffOrgFilter === 'all' || s.org_id === staffOrgFilter;
      const matchQ =
        !q ||
        s.full_name.toLowerCase().includes(q) ||
        s.username.toLowerCase().includes(q);
      return matchRole && matchOrg && matchQ;
    });
  }, [allStaff, hasStaffFilter, staffRoleFilter, staffOrgFilter, staffSearch]);

  const filteredAudits = useMemo(
    () =>
      auditLogs.filter((a) => {
        const q = auditSearch.trim().toLowerCase();
        const matchQ =
          !q ||
          a.actor.toLowerCase().includes(q) ||
          a.details.toLowerCase().includes(q) ||
          a.orgName.toLowerCase().includes(q);
        const matchOrg = auditOrgFilter === 'all' || a.orgName === auditOrgFilter;
        const matchAct = auditActionFilter === 'all' || a.action === auditActionFilter;
        const matchCli = auditClientFilter === 'all' || a.clientType === auditClientFilter;
        return matchQ && matchOrg && matchAct && matchCli;
      }),
    [auditLogs, auditSearch, auditOrgFilter, auditActionFilter, auditClientFilter],
  );

  const totalMrrPkr = marts
    .filter((m) => m.status !== 'SUSPENDED')
    .reduce((sum, m) => sum + (PLAN_MONTHLY_PKR[m.plan] ?? 0), 0);

  const uniqueAuditOrgs = Array.from(new Set(auditLogs.map((a) => a.orgName).filter(Boolean)));
  const uniqueAuditActions = Array.from(new Set(auditLogs.map((a) => a.action).filter(Boolean)));

  // ─── LOGIN SCREEN WITH CASE-INSENSITIVE CAPTCHA ──────────────────────────
  if (!sessionUser) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-gradient-to-b from-slate-200 via-slate-100 to-slate-200 text-slate-900">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shadow">
            <Crown className="h-5 w-5" />
          </div>
          <div>
            <div className="text-base font-black tracking-tight text-slate-900">ZENTHROPIC</div>
            <div className="text-[11px] font-semibold text-slate-500 -mt-1">Online Business Solutions</div>
          </div>
        </div>

        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm bg-white border border-slate-300 rounded-xl shadow-lg p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h1 className="text-sm font-extrabold text-slate-800 flex items-center gap-1.5">
              <span>Login to Zenthropic Master</span>
              <Lock className="h-3.5 w-3.5 text-amber-500" />
            </h1>
          </div>

          {authError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {authError}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">User Name</label>
            <input
              type="text"
              required
              value={loginUser}
              onChange={(e) => setLoginUser(e.target.value)}
              placeholder="Enter admin username"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Password</label>
            <input
              type="password"
              required
              value={loginPass}
              onChange={(e) => setLoginPass(e.target.value)}
              placeholder="Enter master passkey"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Security Code</label>
            <div className="flex items-center gap-2 mb-2">
              <div
                className="flex-1 select-none py-2 px-3 rounded-lg border border-slate-300 bg-slate-100 text-center font-mono text-lg font-black tracking-[0.35em] text-slate-700 italic"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(45deg, transparent, transparent 6px, rgba(15,23,42,0.05) 6px, rgba(15,23,42,0.05) 12px)',
                }}
              >
                {captchaTarget}
              </div>
              <button
                type="button"
                onClick={() => setCaptchaTarget(randomCaptchaCode())}
                className="p-2 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-600"
                title="Refresh Security Code"
              >
                <RotateCw className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              required
              maxLength={5}
              value={captchaInput}
              onChange={(e) => setCaptchaInput(e.target.value)}
              placeholder="Enter code (case-insensitive)"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/40"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Remember me next time.</span>
          </label>

          <button
            type="submit"
            className="w-full py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm transition"
          >
            Login
          </button>
        </form>

        <p className="mt-4 text-[11px] text-slate-500">
          Powered by Zenthropic Technologies · Hyderabad, Sindh
        </p>
      </div>
    );
  }

  const cardCls = isLight
    ? 'bg-white border border-slate-200 rounded-xl shadow-xs'
    : 'bg-slate-900 border border-slate-800 rounded-xl';

  return (
    <div className={`min-h-screen flex flex-col ${isLight ? 'bg-slate-100 text-slate-900' : 'bg-slate-950 text-slate-100'}`}>
      <header className="bg-slate-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center font-black">
            <Crown className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-black tracking-tight">ZENTHROPIC MASTER CONSOLE v3.0</div>
            <div className="text-[10px] text-slate-400">
              Active Target: <strong className={env === 'prd' ? 'text-emerald-400' : 'text-amber-400'}>{ENVS[env].label}</strong>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="inline-flex rounded-lg bg-slate-800 p-0.5">
            {(['uat', 'prd'] as const).map((e) => (
              <button
                key={e}
                onClick={() => setEnv(e)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                  env === e
                    ? e === 'prd'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-amber-500 text-slate-950'
                    : 'text-slate-300'
                }`}
              >
                {ENVS[e].label}
              </button>
            ))}
          </div>

          <span className="text-slate-300 hidden md:inline">
            Welcome, <strong className="text-white">{sessionUser}</strong> | Orgs: <strong>{marts.length}</strong> | Staff: <strong>{allStaff.length}</strong>
          </span>

          <button
            onClick={() => {
              setOpenGroups((p) => ({ ...p, audit: true }));
              setActiveSub('aud_complaints');
            }}
            title="Open Complaints & Support Tickets"
            className="relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
          >
            <Bell className={`h-3.5 w-3.5 ${complaints.some((c) => c.status === 'OPEN') ? 'text-rose-400 animate-pulse' : 'text-slate-400'}`} />
            <span className="hidden sm:inline">Complaints</span>
            {complaints.filter((c) => c.status === 'OPEN').length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-black">
                {complaints.filter((c) => c.status === 'OPEN').length}
              </span>
            )}
          </button>

          <button onClick={() => setTheme(isLight ? 'dark' : 'light')} className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700">
            {isLight ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5 text-amber-400" />}
          </button>

          <button onClick={() => void loadData()} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            onClick={() => {
              void recordAudit('ADMIN_LOGOUT', 'Master Console', 'Admin signed out');
              sessionStorage.removeItem('zent_master_user');
              sessionStorage.removeItem('zent_master_token');
              setSessionUser(null);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-600 text-white font-semibold"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col md:flex-row">
        {/* POSWORKER-STYLE COLLAPSIBLE ACCORDION SIDEBAR */}
        <aside className={`w-full md:w-72 shrink-0 border-r p-2.5 space-y-1.5 overflow-y-auto ${isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'}`}>
          <div className="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
            Enterprise Modules (9 Groups · 22 Sub-Modules)
          </div>
          {MASTER_NAV_GROUPS.map((grp) => {
            const isOpen = Boolean(openGroups[grp.id]);
            return (
              <div key={grp.id} className="rounded-lg overflow-hidden border border-slate-200/70 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setOpenGroups((prev) => ({ ...prev, [grp.id]: !prev[grp.id] }))}
                  className={`w-full flex items-center justify-between px-3 py-2 text-xs font-extrabold transition ${
                    isLight ? 'bg-slate-50 hover:bg-slate-100 text-slate-800' : 'bg-slate-800/70 hover:bg-slate-800 text-slate-100'
                  }`}
                >
                  <span>{grp.label}</span>
                  {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                </button>
                {isOpen && (
                  <div className="p-1 space-y-0.5">
                    {grp.items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveSub(item.id)}
                        className={`w-full text-left px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                          activeSub === item.id
                            ? 'bg-amber-500 text-slate-950 font-bold'
                            : isLight
                              ? 'text-slate-600 hover:bg-slate-100'
                              : 'text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </aside>

        <main className="flex-1 p-5 space-y-5 overflow-y-auto">
          {message && (
            <div className="px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{message}</span>
            </div>
          )}

          {issuedKey && (
            <div className={`${cardCls} p-4 border-amber-400 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
              <div className="min-w-0">
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <KeyRound className="h-4 w-4 text-amber-500" />
                  Enterprise License Key for {issuedKey.orgName}
                </div>
                <code className="block mt-1 text-[11px] font-mono break-all text-amber-600">{issuedKey.key}</code>
              </div>
              <button
                onClick={() => {
                  void navigator.clipboard.writeText(issuedKey.key);
                  setMessage('License key copied to clipboard.');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold shrink-0"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Key
              </button>
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className={`${cardCls} p-4 flex items-center justify-between`}>
              <div>
                <p className="text-xs text-slate-500 font-medium">Organizations ({env.toUpperCase()})</p>
                <p className="text-2xl font-black mt-1">{marts.length}</p>
              </div>
              <Building2 className="h-7 w-7 text-amber-500" />
            </div>
            <div className={`${cardCls} p-4 flex items-center justify-between`}>
              <div>
                <p className="text-xs text-slate-500 font-medium">Estimated MRR</p>
                <p className="text-2xl font-black mt-1 text-emerald-600">Rs. {totalMrrPkr.toLocaleString()}</p>
              </div>
              <CreditCard className="h-7 w-7 text-emerald-500" />
            </div>
            <div className={`${cardCls} p-4 flex items-center justify-between`}>
              <div>
                <p className="text-xs text-slate-500 font-medium">Staff Users</p>
                <p className="text-2xl font-black mt-1 text-cyan-600">{allStaff.length}</p>
              </div>
              <Users className="h-7 w-7 text-cyan-500" />
            </div>
            <div className={`${cardCls} p-4 flex items-center justify-between`}>
              <div>
                <p className="text-xs text-slate-500 font-medium">Active Counters</p>
                <p className="text-2xl font-black mt-1">{allCounters.filter((c) => c.is_active).length}</p>
              </div>
              <Layers className="h-7 w-7 text-slate-400" />
            </div>
          </div>

          {/* SUB-MODULE: PRODUCT MATRIX */}
          {activeSub === 'product_matrix' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {PRODUCT_CATALOG.map((prod) => {
                const count = marts.filter((m) => m.productSlug === prod.slug).length;
                return (
                  <div key={prod.slug} className={`${cardCls} p-5 space-y-2`}>
                    <div className="text-xs font-bold text-amber-600 uppercase">{prod.status}</div>
                    <div className="text-sm font-black">{prod.name}</div>
                    <div className="text-xs text-slate-500">{count} Organizations in {env.toUpperCase()}</div>
                  </div>
                );
              })}
            </div>
          )}

          {/* SUB-MODULE: EXEC KPIS / ORG DIRECTORY / SUSPENDED / REVOKE / BILLING LEDGER / COUNTER OVERRIDES */}
          {(activeSub === 'exec_kpis' ||
            activeSub === 'org_directory' ||
            activeSub === 'org_suspended' ||
            activeSub === 'lic_revoke' ||
            activeSub === 'bill_ledger' ||
            activeSub === 'bill_counters') && (
            <>
              <div className={`${cardCls} p-3.5 flex flex-wrap gap-2.5 items-center justify-between`}>
                <div className="flex items-center gap-2 text-xs font-bold text-amber-600">
                  <Megaphone className="h-4 w-4 shrink-0" />
                  <span>Global Broadcast Banner:</span>
                </div>
                <input
                  type="text"
                  value={broadcastText}
                  onChange={(e) => setBroadcastText(e.target.value)}
                  placeholder="Send live announcement to all logged-in MartPOS stores (e.g. Scheduled update tonight 11 PM)..."
                  className={`flex-1 min-w-[240px] px-3 py-1.5 text-xs rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handlePublishBroadcast(false)}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs"
                  >
                    Broadcast Live
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePublishBroadcast(true)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${isLight ? 'border-slate-300 hover:bg-slate-100' : 'border-slate-700 hover:bg-slate-800'}`}
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className={`${cardCls} p-3.5 flex flex-wrap gap-2.5 items-center justify-between`}>
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search org name, owner email, or city..."
                    className={`w-full pl-9 pr-3 py-2 text-xs rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}
                  />
                </div>
                <select value={productFilter} onChange={(e) => setProductFilter(e.target.value)} className={`px-2.5 py-2 text-xs rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}>
                  <option value="all">All Products</option>
                  {PRODUCT_CATALOG.map((p) => <option key={p.slug} value={p.slug}>{PRODUCT_LABELS[p.slug]}</option>)}
                </select>
                <select value={planFilter} onChange={(e) => setPlanFilter(e.target.value)} className={`px-2.5 py-2 text-xs rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}>
                  <option value="all">All Plans</option>
                  {PLAN_PRICING.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <select value={counterFilter} onChange={(e) => setCounterFilter(e.target.value as 'all' | 'multi' | 'single')} className={`px-2.5 py-2 text-xs rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}>
                  <option value="all">All Counters</option>
                  <option value="multi">Multi-Counter</option>
                  <option value="single">Single-Counter</option>
                </select>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | 'ACTIVE' | 'SUSPENDED')} className={`px-2.5 py-2 text-xs rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}>
                  <option value="all">All Status</option>
                  <option value="ACTIVE">Active</option>
                  <option value="SUSPENDED">Suspended</option>
                </select>
                <div className="flex items-center gap-1.5 border-l border-slate-200 dark:border-slate-700 pl-2.5">
                  <span className="text-[11px] font-bold text-slate-500 whitespace-nowrap">Plan / Extend Duration:</span>
                  <select
                    value={[7, 14, 30, 90, 180, 365].includes(actionDays) ? String(actionDays) : 'custom'}
                    onChange={(e) => {
                      if (e.target.value !== 'custom') setActionDays(Number(e.target.value));
                    }}
                    className={`px-2.5 py-2 text-xs font-bold rounded-lg border ${isLight ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-amber-500/10 border-amber-500/40 text-amber-300'}`}
                  >
                    <option value="7">7 Days</option>
                    <option value="14">14 Days</option>
                    <option value="30">30 Days (1 Month)</option>
                    <option value="90">90 Days (3 Months)</option>
                    <option value="180">180 Days (6 Months)</option>
                    <option value="365">365 Days (1 Year)</option>
                    <option value="custom">Custom Days</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={actionDays}
                    onChange={(e) => setActionDays(Math.max(1, Number(e.target.value) || 1))}
                    title="Custom duration in days"
                    className={`w-16 px-2 py-2 text-xs font-mono font-bold rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}
                  />
                </div>
              </div>

              <div className={`${cardCls} overflow-hidden`}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className={`border-b ${isLight ? 'border-slate-200 bg-slate-50 text-slate-500' : 'border-slate-800 bg-slate-950 text-slate-400'} uppercase text-[11px] font-bold`}>
                        <th className="py-3 px-4">Organization</th>
                        <th className="py-3 px-4">Product</th>
                        <th className="py-3 px-4">Package</th>
                        <th className="py-3 px-4">Users & Roles</th>
                        <th className="py-3 px-4">Counters</th>
                        <th className="py-3 px-4">Monthly Rate</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
                      {(activeSub === 'org_suspended' ? filteredOrgs.filter((m) => m.status === 'SUSPENDED') : filteredOrgs).map((m) => (
                        <tr key={m.orgId} className={isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'}>
                          <td className="py-3 px-4">
                            <div className="font-bold">{m.name}</div>
                            <div className="text-[11px] text-slate-500">{m.ownerEmail} · {m.city}</div>
                          </td>
                          <td className="py-3 px-4 font-bold text-amber-600">{PRODUCT_LABELS[m.productSlug] || m.productSlug}</td>
                          <td className="py-3 px-4">
                            <select
                              value={m.plan}
                              onChange={(e) => {
                                const p = e.target.value;
                                const maxC = p === 'custom' ? 8 : p === 'six_counters' ? 6 : p === 'three_counters' ? 3 : 1;
                                void handlePlanChange(m, p, maxC);
                              }}
                              className={`px-2 py-1 rounded-md border text-[11px] font-semibold ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}
                            >
                              {PLAN_PRICING.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold">{m.usersCount} user(s)</div>
                            <div className="text-[10px] text-slate-500">{m.staff.length > 0 ? m.staff.map((s) => s.role).join(', ') : 'admin'}</div>
                          </td>
                          <td className="py-3 px-4 font-bold">{m.countersCount} / {m.maxCounters}</td>
                          <td className="py-3 px-4 font-mono font-bold">Rs. {(PLAN_MONTHLY_PKR[m.plan] ?? 0).toLocaleString()}</td>
                          <td className="py-3 px-4 font-bold">
                            <span className={m.status === 'SUSPENDED' ? 'text-rose-600' : 'text-emerald-600'}>{m.status}</span>
                          </td>
                          <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                            <button onClick={() => setSelectedMart(m)} className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md border text-[11px] font-semibold ${isLight ? 'border-slate-300' : 'border-slate-700'}`} title="Inspect"><Eye className="h-3.5 w-3.5" /></button>
                            <button onClick={() => handleDownloadInvoice(m)} className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md border text-[11px] font-semibold ${isLight ? 'border-slate-300' : 'border-slate-700'}`} title="Download PKR Invoice"><Receipt className="h-3.5 w-3.5 text-emerald-600" /></button>
                            <button onClick={() => void handleIssueKey(m, actionDays)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-amber-500 text-slate-950 text-[11px] font-bold" title={`Issue ${actionDays}-day HMAC Key`}><KeyRound className="h-3.5 w-3.5" />Issue</button>
                            <button onClick={() => void handleExtendTrial(m, actionDays)} className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md border text-[11px] font-semibold ${isLight ? 'border-slate-300' : 'border-slate-700'}`} title={`Extend by +${actionDays} Days`}><CalendarPlus className="h-3.5 w-3.5 text-amber-500" />+{actionDays}d</button>
                            <button onClick={() => void handleForceLogoutOrg(m)} className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md border text-[11px] font-semibold ${isLight ? 'border-slate-300' : 'border-slate-700'}`} title="Force Logout Active Sessions"><PowerOff className="h-3.5 w-3.5 text-slate-600" /></button>
                            <button onClick={() => void handleSuspend(m)} className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-rose-200 text-rose-600 text-[11px] font-semibold" title="Suspend / Reactivate"><Ban className="h-3.5 w-3.5" /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Payment Verification & Underpayment Desk */}
              {(() => {
                const txRows = auditLogs
                  .filter((a) => a.action === 'PAYMENT_TRANSACTION')
                  .slice(0, 15)
                  .map((a) => {
                    let parsed: {
                      tid?: string;
                      provider?: string;
                      expectedAmountPkr?: number;
                      plan?: string;
                      billingCycle?: string;
                      autoRenew?: boolean;
                      status?: string;
                    } = {};
                    try {
                      parsed = JSON.parse(a.details) as typeof parsed;
                    } catch {
                      // ignore
                    }
                    const decisionRow = auditLogs.find(
                      (d) =>
                        (d.action === 'PAYMENT_VERIFIED' ||
                          d.action === 'PAYMENT_UNDERPAID' ||
                          d.action === 'PAYMENT_REJECTED') &&
                        parsed.tid &&
                        d.details.includes(parsed.tid),
                    );
                    return {
                      audit: a,
                      parsed,
                      finalStatus: decisionRow ? decisionRow.action : parsed.status || 'PENDING_VERIFICATION',
                    };
                  });
                if (txRows.length === 0) return null;
                return (
                  <div className={`${cardCls} overflow-hidden mt-4`}>
                    <div className={`px-4 py-3 border-b ${isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-800 bg-slate-950'} flex items-center justify-between`}>
                      <span className="text-xs font-black uppercase">Payment &amp; TID Verification Desk ({txRows.length})</span>
                      <span className="text-[11px] text-slate-500">Verify exact PKR received in NayaPay / Bank before approving</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className={`border-b ${isLight ? 'border-slate-200 bg-slate-50 text-slate-500' : 'border-slate-800 bg-slate-950 text-slate-400'} uppercase text-[11px] font-bold`}>
                            <th className="py-2.5 px-4">Organization</th>
                            <th className="py-2.5 px-4">Package</th>
                            <th className="py-2.5 px-4">Expected PKR</th>
                            <th className="py-2.5 px-4">Method &amp; TID</th>
                            <th className="py-2.5 px-4">Status</th>
                            <th className="py-2.5 px-4 text-right">Verify Payment</th>
                          </tr>
                        </thead>
                        <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
                          {txRows.map(({ audit, parsed, finalStatus }) => {
                            const matchedOrg = marts.find((m) => m.name.toLowerCase() === audit.orgName.toLowerCase());
                            const tid = parsed.tid || 'N/A';
                            const expPkr = Number(parsed.expectedAmountPkr || 0);
                            return (
                              <tr key={audit.id}>
                                <td className="py-2.5 px-4 font-bold">
                                  {audit.orgName}
                                  <div className="text-[10px] font-normal text-slate-500">{new Date(audit.timestamp).toLocaleString()}</div>
                                </td>
                                <td className="py-2.5 px-4">
                                  {parsed.plan || 'single'} ({parsed.billingCycle || 'monthly'})
                                  {parsed.autoRenew && (
                                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 text-[10px] font-bold">
                                      Auto-Renew
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-4 font-mono font-black">Rs. {expPkr.toLocaleString()}</td>
                                <td className="py-2.5 px-4 font-mono">
                                  <span className="uppercase text-[10px] font-bold text-amber-600 mr-1.5">{parsed.provider}</span>
                                  {tid}
                                </td>
                                <td className="py-2.5 px-4">
                                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    finalStatus === 'PAYMENT_VERIFIED' || finalStatus === 'AUTO_AUTHORIZED'
                                      ? 'bg-emerald-500/15 text-emerald-700'
                                      : finalStatus === 'PAYMENT_UNDERPAID' || finalStatus === 'PAYMENT_REJECTED'
                                        ? 'bg-rose-500/15 text-rose-700'
                                        : 'bg-amber-500/15 text-amber-700'
                                  }`}>
                                    {finalStatus}
                                  </span>
                                </td>
                                <td className="py-2.5 px-4 text-right space-x-1 whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => void handlePaymentDecision(matchedOrg?.orgId, audit.orgName, tid, expPkr, 'PAYMENT_VERIFIED')}
                                    className="px-2 py-1 rounded bg-emerald-600 text-white font-bold text-[10px]"
                                  >
                                    Approve Full
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handlePaymentDecision(matchedOrg?.orgId, audit.orgName, tid, expPkr, 'PAYMENT_UNDERPAID')}
                                    className="px-2 py-1 rounded bg-amber-500 text-slate-950 font-bold text-[10px]"
                                  >
                                    Underpaid (Suspend)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handlePaymentDecision(matchedOrg?.orgId, audit.orgName, tid, expPkr, 'PAYMENT_REJECTED')}
                                    className="px-2 py-1 rounded bg-rose-600 text-white font-bold text-[10px]"
                                  >
                                    Reject
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}
            </>
          )}

          {/* SUB-MODULE: ONBOARD NEW ORGANIZATION */}
          {activeSub === 'org_onboard' && (
            <form onSubmit={(e) => void handleCreateOrg(e)} className={`${cardCls} p-6 max-w-2xl space-y-4`}>
              <h2 className="text-base font-black">Onboard New Organization ({env.toUpperCase()})</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div><label className="block font-bold mb-1">Organization Name *</label><input required value={newOrgName} onChange={(e) => setNewOrgName(e.target.value)} className={`w-full px-3 py-2 rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`} /></div>
                <div><label className="block font-bold mb-1">Owner Email *</label><input type="email" required value={newOwnerEmail} onChange={(e) => setNewOwnerEmail(e.target.value)} className={`w-full px-3 py-2 rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`} /></div>
                <div><label className="block font-bold mb-1">Phone</label><input value={newOwnerPhone} onChange={(e) => setNewOwnerPhone(e.target.value)} className={`w-full px-3 py-2 rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`} /></div>
                <div><label className="block font-bold mb-1">City</label><input value={newCity} onChange={(e) => setNewCity(e.target.value)} className={`w-full px-3 py-2 rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`} /></div>
                <div><label className="block font-bold mb-1">Product</label><select value={newProduct} onChange={(e) => setNewProduct(e.target.value)} className={`w-full px-3 py-2 rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}>{PRODUCT_CATALOG.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}</select></div>
                <div><label className="block font-bold mb-1">Package Plan</label><select value={newPlan} onChange={(e) => { const p = e.target.value; setNewPlan(p); setNewCounters(p === 'custom' ? 8 : p === 'six_counters' ? 6 : p === 'three_counters' ? 3 : 1); }} className={`w-full px-3 py-2 rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}>{PLAN_PRICING.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
              </div>
              <button type="submit" className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs">Create Organization & Provision Counter</button>
            </form>
          )}

          {/* SUB-MODULE: ISSUE LICENSE */}
          {activeSub === 'lic_issue' && (
            <div className={`${cardCls} p-6 max-w-xl space-y-4 text-xs`}>
              <h2 className="text-base font-black">Issue Signed Enterprise License Key ({env.toUpperCase()})</h2>
              <div><label className="block font-bold mb-1">Select Organization</label><select value={licOrgId} onChange={(e) => setLicOrgId(e.target.value)} className={`w-full px-3 py-2 rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}>{marts.map((m) => <option key={m.orgId} value={m.orgId}>{m.name} ({m.plan})</option>)}</select></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block font-bold mb-1">Duration (Days)</label><input type="number" min={1} max={3650} value={licDays} onChange={(e) => setLicDays(Number(e.target.value))} className={`w-full px-3 py-2 rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`} /></div>
                <div><label className="block font-bold mb-1">Machine Fingerprint (Optional)</label><input value={licMachine} onChange={(e) => setLicMachine(e.target.value)} placeholder="Bind to specific PC" className={`w-full px-3 py-2 rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`} /></div>
              </div>
              <button
                onClick={() => {
                  const target = marts.find((m) => m.orgId === licOrgId);
                  if (target) void handleIssueKey(target, licDays, licMachine);
                }}
                className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold"
              >
                Generate Cryptographic Key
              </button>
            </div>
          )}

          {/* SUB-MODULE: VERIFY LICENSE */}
          {activeSub === 'lic_verify' && (
            <div className={`${cardCls} p-6 max-w-xl space-y-4 text-xs`}>
              <h2 className="text-base font-black">Decode & Inspect Enterprise License Key</h2>
              <textarea rows={3} value={verifyKeyInput} onChange={(e) => setVerifyKeyInput(e.target.value)} placeholder="Paste ZENT.xxx.sig key here..." className={`w-full p-3 rounded-lg border font-mono ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`} />
              <button onClick={handleVerifyKey} className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold">Inspect Key</button>
              {verifyKeyResult && <pre className="p-3 rounded-lg bg-slate-950 text-emerald-400 font-mono text-[11px] overflow-x-auto">{verifyKeyResult}</pre>}
            </div>
          )}

          {/* SUB-MODULE: PLAN MATRIX */}
          {activeSub === 'bill_plans' && (
            <div className={`${cardCls} overflow-hidden`}>
              <table className="w-full text-left border-collapse text-xs">
                <thead><tr className={`border-b ${isLight ? 'border-slate-200 bg-slate-50 text-slate-500' : 'border-slate-800 bg-slate-950 text-slate-400'} uppercase text-[11px] font-bold`}><th className="py-3 px-4">Plan</th><th className="py-3 px-4">Counters</th><th className="py-3 px-4">Monthly (PKR)</th><th className="py-3 px-4">Yearly (PKR)</th></tr></thead>
                <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
                  {PLAN_PRICING.map((p) => (
                    <tr key={p.id}><td className="py-3 px-4 font-bold">{p.name}</td><td className="py-3 px-4">{p.counters}</td><td className="py-3 px-4 font-mono">Rs. {p.monthly.toLocaleString()}</td><td className="py-3 px-4 font-mono">Rs. {p.yearly.toLocaleString()}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* SUB-MODULE: CONNECTED TERMINALS */}
          {activeSub === 'term_list' && (
            <div className={`${cardCls} overflow-hidden`}>
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 font-bold text-sm">Connected Terminals ({allCounters.length})</div>
              <table className="w-full text-left border-collapse text-xs">
                <thead><tr className={`border-b ${isLight ? 'border-slate-200 bg-slate-50 text-slate-500' : 'border-slate-800 bg-slate-950 text-slate-400'} uppercase text-[11px] font-bold`}><th className="py-3 px-4">Code</th><th className="py-3 px-4">Name</th><th className="py-3 px-4">Type</th><th className="py-3 px-4">Last Heartbeat</th><th className="py-3 px-4">Status</th></tr></thead>
                <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
                  {allCounters.map((c) => (
                    <tr key={c.id}><td className="py-3 px-4 font-mono font-bold">{c.counter_code}</td><td className="py-3 px-4">{c.counter_name}</td><td className="py-3 px-4 uppercase">{c.counter_type}</td><td className="py-3 px-4 text-slate-500">{new Date(c.last_heartbeat).toLocaleString()}</td><td className="py-3 px-4 font-bold text-emerald-600">{c.is_active ? 'ONLINE' : 'OFFLINE'}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* SUB-MODULE: PROVISION NEW COUNTER */}
          {activeSub === 'term_provision' && (
            <form onSubmit={(e) => void handleProvisionCounter(e)} className={`${cardCls} p-6 max-w-lg space-y-4 text-xs`}>
              <h2 className="text-base font-black">Provision New Counter Terminal ({env.toUpperCase()})</h2>
              <div><label className="block font-bold mb-1">Organization</label><select value={provOrgId} onChange={(e) => setProvOrgId(e.target.value)} className={`w-full px-3 py-2 rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}>{marts.map((m) => <option key={m.orgId} value={m.orgId}>{m.name}</option>)}</select></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block font-bold mb-1">Counter Code</label><input required value={provCode} onChange={(e) => setProvCode(e.target.value)} className={`w-full px-3 py-2 rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`} /></div>
                <div><label className="block font-bold mb-1">Type</label><select value={provType} onChange={(e) => setProvType(e.target.value as 'desktop' | 'web')} className={`w-full px-3 py-2 rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}><option value="desktop">Desktop</option><option value="web">Web</option></select></div>
              </div>
              <div><label className="block font-bold mb-1">Terminal Name</label><input required value={provName} onChange={(e) => setProvName(e.target.value)} className={`w-full px-3 py-2 rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`} /></div>
              <button type="submit" className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold">Provision Counter</button>
            </form>
          )}

          {/* SUB-MODULE: STAFF DIRECTORY */}
          {activeSub === 'usr_directory' && (
            <div className="space-y-4">
              <div className={`${cardCls} p-3.5 flex flex-wrap gap-2.5 items-center`}>
                <input
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  placeholder="Search staff name or username..."
                  className={`flex-1 min-w-[200px] px-3 py-2 text-xs rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}
                />
                <select value={staffOrgFilter} onChange={(e) => setStaffOrgFilter(e.target.value)} className={`px-3 py-2 text-xs rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}>
                  <option value="all">Select Organization...</option>
                  {marts.map((m) => <option key={m.orgId} value={m.orgId}>{m.name}</option>)}
                </select>
                <select value={staffRoleFilter} onChange={(e) => setStaffRoleFilter(e.target.value)} className={`px-3 py-2 text-xs rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}>
                  <option value="all">Select Role...</option>
                  <option value="admin">Admin</option>
                  <option value="store_manager">Manager</option>
                  <option value="cashier">Cashier</option>
                  <option value="finance">Finance</option>
                </select>
                {hasStaffFilter && (
                  <button
                    onClick={() => {
                      setStaffOrgFilter('all');
                      setStaffRoleFilter('all');
                      setStaffSearch('');
                    }}
                    className={`px-3 py-2 text-xs font-semibold rounded-lg border ${isLight ? 'bg-slate-100 border-slate-300 hover:bg-slate-200' : 'bg-slate-800 border-slate-700 hover:bg-slate-700'}`}
                  >
                    Reset Filters
                  </button>
                )}
              </div>
              <div className={`${cardCls} overflow-hidden`}>
                <table className="w-full text-left border-collapse text-xs">
                  <thead><tr className={`border-b ${isLight ? 'border-slate-200 bg-slate-50 text-slate-500' : 'border-slate-800 bg-slate-950 text-slate-400'} uppercase text-[11px] font-bold`}><th className="py-3 px-4">Organization</th><th className="py-3 px-4">Full Name</th><th className="py-3 px-4">Username</th><th className="py-3 px-4">Role</th><th className="py-3 px-4">Status</th></tr></thead>
                  <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
                    {!hasStaffFilter ? (
                      <tr>
                        <td colSpan={5} className="py-10 px-4 text-center text-slate-500">
                          Apply an Organization, Role, or Search filter above to view staff users.
                        </td>
                      </tr>
                    ) : filteredStaff.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 px-4 text-center text-slate-500">
                          No staff users match the selected filters.
                        </td>
                      </tr>
                    ) : (
                      filteredStaff.map((st) => {
                        const org = marts.find((m) => m.orgId === st.org_id);
                        return (<tr key={st.id}><td className="py-3 px-4 font-bold">{org?.name || st.org_id.slice(0, 10)}</td><td className="py-3 px-4">{st.full_name}</td><td className="py-3 px-4 font-mono">{st.username}</td><td className="py-3 px-4 uppercase font-bold text-amber-600">{st.role}</td><td className="py-3 px-4 font-bold text-emerald-600">{st.is_active ? 'ACTIVE' : 'DISABLED'}</td></tr>);
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SUB-MODULE: ADD STAFF */}
          {activeSub === 'usr_create' && (
            <form onSubmit={(e) => void handleAddStaff(e)} className={`${cardCls} p-6 max-w-lg space-y-4 text-xs`}>
              <h2 className="text-base font-black">Add Staff User to Organization ({env.toUpperCase()})</h2>
              <div><label className="block font-bold mb-1">Organization</label><select value={addStaffOrgId} onChange={(e) => setAddStaffOrgId(e.target.value)} className={`w-full px-3 py-2 rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}>{marts.map((m) => <option key={m.orgId} value={m.orgId}>{m.name}</option>)}</select></div>
              <div><label className="block font-bold mb-1">Full Name</label><input required value={addStaffName} onChange={(e) => setAddStaffName(e.target.value)} className={`w-full px-3 py-2 rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block font-bold mb-1">Username</label><input required value={addStaffUser} onChange={(e) => setAddStaffUser(e.target.value)} className={`w-full px-3 py-2 rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`} /></div>
                <div><label className="block font-bold mb-1">Role</label><select value={addStaffRole} onChange={(e) => setAddStaffRole(e.target.value)} className={`w-full px-3 py-2 rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}><option value="admin">Admin</option><option value="store_manager">Manager</option><option value="cashier">Cashier</option><option value="finance">Finance</option></select></div>
              </div>
              <button type="submit" className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold">Add Staff User</button>
            </form>
          )}

          {/* SUB-MODULE: ROLE MATRIX */}
          {activeSub === 'usr_roles' && (
            <div className={`${cardCls} p-6 text-xs space-y-2`}>
              <h2 className="text-sm font-black">Role Permissions Matrix (Tenant-Isolated)</h2>
              <p><strong>Admin:</strong> Full module access, staff creation, screen permissions, settings</p>
              <p><strong>Store Manager:</strong> Dashboard, POS, Products, Inventory, Purchases, Suppliers, Customers, Returns, Expenses, Cash, Reports</p>
              <p><strong>Cashier:</strong> Dashboard, POS Billing, Products (view), Inventory (view), Customers, Returns, Cash</p>
              <p><strong>Finance:</strong> Dashboard, Inventory (view), Expenses, Cash Management, Reports</p>
            </div>
          )}

          {/* SUB-MODULE: TELEMETRY CATALOG & SALES */}
          {activeSub === 'tel_catalog' && (
            <div className={`${cardCls} overflow-hidden`}>
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 font-bold text-sm">Synced Cloud SKUs ({allProducts.length})</div>
              <table className="w-full text-left border-collapse text-xs">
                <thead><tr className={`border-b ${isLight ? 'border-slate-200 bg-slate-50 text-slate-500' : 'border-slate-800 bg-slate-950 text-slate-400'} uppercase text-[11px] font-bold`}><th className="py-3 px-4">Product</th><th className="py-3 px-4">Barcode</th><th className="py-3 px-4">Price (PKR)</th><th className="py-3 px-4">Stock</th></tr></thead>
                <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
                  {allProducts.map((p) => (
                    <tr key={p.id}><td className="py-2.5 px-4 font-bold">{p.name}</td><td className="py-2.5 px-4 font-mono">{p.barcode}</td><td className="py-2.5 px-4">Rs. {Math.round(p.selling_price_minor / 100)}</td><td className="py-2.5 px-4">{p.stock_quantity}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeSub === 'tel_sales' && (
            <div className={`${cardCls} overflow-hidden`}>
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 font-bold text-sm">Synced Cloud Invoices ({allSales.length})</div>
              <table className="w-full text-left border-collapse text-xs">
                <thead><tr className={`border-b ${isLight ? 'border-slate-200 bg-slate-50 text-slate-500' : 'border-slate-800 bg-slate-950 text-slate-400'} uppercase text-[11px] font-bold`}><th className="py-3 px-4">Invoice</th><th className="py-3 px-4">Counter</th><th className="py-3 px-4">Tender</th><th className="py-3 px-4">Total (PKR)</th><th className="py-3 px-4">Date</th></tr></thead>
                <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
                  {allSales.map((s) => (
                    <tr key={s.id}><td className="py-2.5 px-4 font-mono font-bold">{s.invoice_number}</td><td className="py-2.5 px-4">{s.counter_code}</td><td className="py-2.5 px-4">{s.tender_type}</td><td className="py-2.5 px-4 font-bold">Rs. {Math.round(s.grand_total_minor / 100)}</td><td className="py-2.5 px-4 text-slate-500">{new Date(s.created_at).toLocaleString()}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* SUB-MODULE: AUDIT LOGS */}
          {(activeSub === 'aud_all' || activeSub === 'aud_security') && (
            <div className="space-y-4">
              <div className={`${cardCls} p-3.5 flex flex-wrap gap-2.5 items-center`}>
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input type="text" value={auditSearch} onChange={(e) => setAuditSearch(e.target.value)} placeholder="Search actor, org, or details..." className={`w-full pl-9 pr-3 py-2 text-xs rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`} />
                </div>
                <select value={auditOrgFilter} onChange={(e) => setAuditOrgFilter(e.target.value)} className={`px-2.5 py-2 text-xs rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}><option value="all">All Organizations</option>{uniqueAuditOrgs.map((o) => <option key={o} value={o}>{o}</option>)}</select>
                <select value={auditActionFilter} onChange={(e) => setAuditActionFilter(e.target.value)} className={`px-2.5 py-2 text-xs rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}><option value="all">All Actions</option>{uniqueAuditActions.map((act) => <option key={act} value={act}>{act}</option>)}</select>
                <select value={auditClientFilter} onChange={(e) => setAuditClientFilter(e.target.value)} className={`px-2.5 py-2 text-xs rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'}`}><option value="all">All Clients</option><option value="web">Web</option><option value="desktop">Desktop</option><option value="master_admin">Master Admin</option></select>
                <button onClick={exportAuditCsv} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold"><Download className="h-3.5 w-3.5" />Export CSV</button>
              </div>
              <div className={`${cardCls} overflow-hidden`}>
                <table className="w-full text-left border-collapse text-xs">
                  <thead><tr className={`border-b ${isLight ? 'border-slate-200 bg-slate-50 text-slate-500' : 'border-slate-800 bg-slate-950 text-slate-400'} uppercase text-[11px] font-bold`}><th className="py-3 px-4">Timestamp</th><th className="py-3 px-4">Organization</th><th className="py-3 px-4">Actor (Role)</th><th className="py-3 px-4">Action</th><th className="py-3 px-4">Client</th><th className="py-3 px-4">Details</th></tr></thead>
                  <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
                    {(activeSub === 'aud_security'
                      ? filteredAudits.filter((a) => ['ADMIN_LOGIN', 'USER_LOGIN', 'LICENSE_ISSUED', 'LICENSE_REVOKED'].includes(a.action))
                      : filteredAudits
                    ).map((a) => (
                      <tr key={a.id}><td className="py-2.5 px-4 text-slate-500">{new Date(a.timestamp).toLocaleString()}</td><td className="py-2.5 px-4 font-bold">{a.orgName}</td><td className="py-2.5 px-4">{a.actor} ({a.actorRole})</td><td className="py-2.5 px-4 font-mono font-bold text-amber-600">{a.action}</td><td className="py-2.5 px-4 uppercase text-[10px] font-bold">{a.clientType}</td><td className="py-2.5 px-4 text-slate-500">{a.details}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SUB-MODULE: COMPLAINTS & SUPPORT */}
          {activeSub === 'aud_complaints' && (
            <div className={`${cardCls} overflow-hidden`}>
              <div className={`px-4 py-3 border-b ${isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-800 bg-slate-950'} flex items-center justify-between`}>
                <span className="text-xs font-black uppercase">User Complaints & Support Tickets ({complaints.length})</span>
                <button onClick={() => void loadData()} className="text-xs font-bold text-amber-600 hover:underline">Refresh</button>
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead><tr className={`border-b ${isLight ? 'border-slate-200 bg-slate-50 text-slate-500' : 'border-slate-800 bg-slate-950 text-slate-400'} uppercase text-[11px] font-bold`}><th className="py-3 px-4">Organization</th><th className="py-3 px-4">Reporter</th><th className="py-3 px-4">Category & Subject</th><th className="py-3 px-4">Status</th><th className="py-3 px-4 text-right">Actions</th></tr></thead>
                <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
                  {complaints.length === 0 ? (
                    <tr><td colSpan={5} className="py-10 px-4 text-center text-slate-500">No complaints submitted in {env.toUpperCase()} yet.</td></tr>
                  ) : (
                    complaints.map((c) => (
                      <tr key={c.id}>
                        <td className="py-3 px-4 font-bold">{c.org_name || 'Organization'}<div className="text-[11px] font-normal text-slate-500">{new Date(c.created_at).toLocaleString()}</div></td>
                        <td className="py-3 px-4">{c.reporter_name}<div className="text-[11px] font-mono text-slate-500">{c.reporter_email}</div></td>
                        <td className="py-3 px-4"><span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 font-bold text-[10px] mr-1.5">{c.category}</span><span className="font-bold">{c.subject}</span><p className="text-[11px] text-slate-500 mt-1">{c.description}</p></td>
                        <td className="py-3 px-4"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${c.status === 'RESOLVED' ? 'bg-emerald-500/15 text-emerald-700' : c.status === 'IN_PROGRESS' ? 'bg-amber-500/15 text-amber-700' : 'bg-rose-500/15 text-rose-700'}`}>{c.status}</span></td>
                        <td className="py-3 px-4 text-right space-x-1.5">
                          {c.status !== 'IN_PROGRESS' && (
                            <button
                              onClick={() => {
                                const client = createClient(ENVS[env].url, ENVS[env].anon);
                                void client.from('complaints').update({ status: 'IN_PROGRESS', updated_at: new Date().toISOString() }).eq('id', c.id).then(() => loadData());
                              }}
                              className="px-2 py-1 rounded bg-amber-500/15 text-amber-700 font-bold text-[11px]"
                            >
                              In Progress
                            </button>
                          )}
                          {c.status !== 'RESOLVED' && (
                            <button
                              onClick={() => {
                                const client = createClient(ENVS[env].url, ENVS[env].anon);
                                void client.from('complaints').update({ status: 'RESOLVED', updated_at: new Date().toISOString() }).eq('id', c.id).then(() => loadData());
                              }}
                              className="px-2 py-1 rounded bg-emerald-500/15 text-emerald-700 font-bold text-[11px]"
                            >
                              Resolve
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* SUB-MODULE: UAT VS PRD COMPARISON */}
          {activeSub === 'env_compare' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className={`${cardCls} p-5 space-y-2`}>
                <div className="flex items-center gap-2 font-bold text-sm"><Database className="h-4 w-4 text-amber-500" />UAT Environment (`zenthropic-uat`)</div>
                <p className="text-xs text-slate-500 font-mono">{ENVS.uat.url}</p>
                <p className="text-sm font-bold">{envStats.uatOrgs} Organizations · {envStats.uatStaff} Staff Users</p>
              </div>
              <div className={`${cardCls} p-5 space-y-2`}>
                <div className="flex items-center gap-2 font-bold text-sm"><Database className="h-4 w-4 text-emerald-500" />PRD Environment (`zenthropic-prd`)</div>
                <p className="text-xs text-slate-500 font-mono">{ENVS.prd.url}</p>
                <p className="text-sm font-bold">{envStats.prdOrgs} Organizations · {envStats.prdStaff} Staff Users</p>
              </div>
            </div>
          )}

          {/* SUB-MODULE: SECURITY POLICIES */}
          {activeSub === 'env_security' && (
            <div className={`${cardCls} p-6 space-y-2.5 text-xs`}>
              <h2 className="text-sm font-black">System & Security Configuration ({env.toUpperCase()})</h2>
              <p><strong>Authentication:</strong> Case-insensitive Visual Captcha + Master Passkey</p>
              <p><strong>Licensing Engine:</strong> HMAC-SHA256 Signed Keys (`ZENT.&lt;payload&gt;.&lt;sig&gt;` — zero JSON files)</p>
              <p><strong>URL Privacy:</strong> Clean root-only state routing across MartPOS & Master Admin</p>
              <p><strong>Tenant Isolation:</strong> Strict `org_id` isolation across Web, Desktop & Supabase</p>
            </div>
          )}
        </main>
      </div>

      {/* Organization Detail Inspector Modal */}
      {selectedMart && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className={`${cardCls} w-full max-w-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto`}>
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-black">{selectedMart.name}</h3>
                <p className="text-xs text-slate-500">Product: <strong>{PRODUCT_LABELS[selectedMart.productSlug]}</strong> · ID: {selectedMart.orgId}</p>
              </div>
              <button onClick={() => setSelectedMart(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div><span className="text-slate-500 block">Owner Email</span><strong>{selectedMart.ownerEmail}</strong></div>
              <div><span className="text-slate-500 block">Phone</span><strong>{selectedMart.phone}</strong></div>
              <div><span className="text-slate-500 block">Plan</span><strong className="uppercase">{selectedMart.plan}</strong></div>
              <div><span className="text-slate-500 block">Counters</span><strong>{selectedMart.countersCount} / {selectedMart.maxCounters}</strong></div>
              <div><span className="text-slate-500 block">Catalog SKUs</span><strong>{selectedMart.productsCount}</strong></div>
              <div><span className="text-slate-500 block">Total Sales</span><strong>{selectedMart.salesCount}</strong></div>
            </div>
            <div>
              <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Organization Users & Roles ({selectedMart.staff.length})</h4>
              <div className="border rounded-lg overflow-hidden border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-[11px] uppercase text-slate-500">
                    <tr><th className="py-2 px-3">Full Name</th><th className="py-2 px-3">Username</th><th className="py-2 px-3">Role</th><th className="py-2 px-3">Status</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {selectedMart.staff.map((st) => (
                      <tr key={st.id}><td className="py-2 px-3 font-medium">{st.full_name}</td><td className="py-2 px-3 font-mono">{st.username}</td><td className="py-2 px-3 uppercase font-bold text-amber-600">{st.role}</td><td className="py-2 px-3 font-bold text-emerald-600">{st.is_active ? 'ACTIVE' : 'DISABLED'}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button onClick={() => { void handleIssueKey(selectedMart); setSelectedMart(null); }} className="px-3.5 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold">Issue Signed License Key</button>
              <button onClick={() => { void handleSuspend(selectedMart); setSelectedMart(null); }} className="px-3.5 py-2 rounded-lg border border-rose-300 text-rose-600 text-xs font-bold">{selectedMart.status === 'SUSPENDED' ? 'Reactivate Org' : 'Revoke & Suspend'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
