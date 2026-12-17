import { useState } from 'react';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { SUBSCRIPTION_PLANS, type BillingCycle, type PaymentProvider, type PlanId } from '@shared/constants/plans';
import { KeyRound, Upload, CheckCircle2, CreditCard, RefreshCw, Database, Mail, ArrowLeft } from 'lucide-react';

interface LicenseRenewalPortalProps {
  defaultOrgName?: string;
  defaultEmail?: string;
  defaultPlan?: PlanId;
  onBack?: () => void;
  onSuccess?: (licenseKey: string, newPlan: PlanId, maxCounters: number) => void;
}

export function LicenseRenewalPortal({
  defaultOrgName = '',
  defaultEmail = '',
  defaultPlan = 'offline_single',
  onBack,
  onSuccess,
}: LicenseRenewalPortalProps): React.JSX.Element {
  const [orgName, setOrgName] = useState(defaultOrgName);
  const [email, setEmail] = useState(defaultEmail);
  const [machineCode, setMachineCode] = useState('');
  const [targetPlan, setTargetPlan] = useState<PlanId>(defaultPlan);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [paymentProvider, setPaymentProvider] = useState<PaymentProvider>('jazzcash');
  const [paymentRef, setPaymentRef] = useState('');
  const [dbBackupJson, setDbBackupJson] = useState<string>('');
  const [dbBackupFileName, setDbBackupFileName] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    licenseKey: string;
    isUpgrade: boolean;
    restoredCounts?: { products: number; customers: number };
  } | null>(null);

  const isUpgradeToOnline = defaultPlan === 'offline_single' && targetPlan !== 'offline_single';
  const planObj = SUBSCRIPTION_PLANS.find((p) => p.id === targetPlan) ?? SUBSCRIPTION_PLANS[0]!;
  const amountPkr = billingCycle === 'yearly' ? planObj.yearlyPkr : planObj.monthlyPkr;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDbBackupFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setDbBackupJson(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsText(file);
  };

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (!orgName.trim() || !email.trim() || !paymentRef.trim()) {
      setError('Organization name, registered email, and payment transaction reference are required.');
      return;
    }
    if (isUpgradeToOnline && !dbBackupJson.trim()) {
      setError('Upgrading from Offline Desktop to Online requires uploading your local DB backup (.json) so your data is restored to Supabase.');
      return;
    }

    setLoading(true);
    try {
      const sb = getSupabase();
      const durationDays = billingCycle === 'yearly' ? 365 : 30;
      const expiresAt = new Date(Date.now() + durationDays * 86400000).toISOString();
      const maxCounters = planObj.maxCounters ?? 1;

      let resolvedOrgId = '';
      if (sb && isSupabaseConfigured) {
        const { data: orgRow } = await sb
          .from('organizations')
          .select('id, name')
          .ilike('name', orgName.trim())
          .maybeSingle();

        if (orgRow?.id) {
          resolvedOrgId = String(orgRow.id);
        } else {
          const { data: newOrg } = await sb
            .from('organizations')
            .insert({
              name: orgName.trim(),
              owner_email: email.trim().toLowerCase(),
              status: 'ACTIVE',
            })
            .select('id')
            .single();
          if (newOrg?.id) resolvedOrgId = String(newOrg.id);
        }
      }

      // Generate HMAC-SHA256 signed ZENT license token
      const { signEnterpriseLicensePayload } = await import('@shared/utils/security');
      const licenseKey = await signEnterpriseLicensePayload({
        orgId: resolvedOrgId || undefined,
        org: orgName.trim(),
        plan: targetPlan,
        maxCounters,
        expiresAt,
        machineCode: machineCode.trim() || 'ANY',
        nonce: Date.now().toString(36).toUpperCase(),
      });

      let restoredCounts: { products: number; customers: number } | undefined;

      if (sb && isSupabaseConfigured && resolvedOrgId) {
        await sb.from('subscriptions').upsert(
          {
            org_id: resolvedOrgId,
            system_slug: 'mart_pos',
            plan: targetPlan,
            status: 'active',
            billing_cycle: billingCycle,
            max_counters: maxCounters,
            license_key: licenseKey,
            expires_at: expiresAt,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'org_id' },
        );

        // If upgrading from offline_single -> online, restore products & customers into Supabase
        if (isUpgradeToOnline && dbBackupJson.trim()) {
          const parsed = JSON.parse(dbBackupJson) as {
            products?: Array<{
              id?: number;
              name: string;
              sku?: string;
              barcode: string;
              cost_price_minor?: number;
              selling_price_minor?: number;
              stock_quantity?: number;
              is_active?: boolean;
            }>;
            customers?: Array<{ name: string; phone?: string; balance_minor?: number }>;
          };

          const prodRows = (parsed.products ?? []).map((p) => ({
            org_id: resolvedOrgId,
            local_id: p.id ?? null,
            name: p.name,
            sku: p.sku ?? null,
            barcode: p.barcode,
            cost_price_minor: p.cost_price_minor ?? 0,
            selling_price_minor: p.selling_price_minor ?? 0,
            stock_quantity: p.stock_quantity ?? 0,
            is_active: p.is_active !== false,
            updated_at: new Date().toISOString(),
          }));
          if (prodRows.length > 0) {
            await sb.from('cloud_products').upsert(prodRows, { onConflict: 'org_id,barcode' });
          }

          const custRows = (parsed.customers ?? []).map((c) => ({
            org_id: resolvedOrgId,
            name: c.name,
            phone: c.phone ?? null,
            balance_minor: c.balance_minor ?? 0,
          }));
          if (custRows.length > 0) {
            await sb.from('cloud_customers').insert(custRows);
          }

          restoredCounts = { products: prodRows.length, customers: custRows.length };
        }

        await sb.from('audit_logs').insert({
          org_id: resolvedOrgId,
          org_name: orgName.trim(),
          actor: email.trim().toLowerCase(),
          actor_role: 'admin',
          action: isUpgradeToOnline ? 'PACKAGE_UPGRADED_DB_RESTORED' : 'LICENSE_RENEWED_OFFLINE',
          details: `Plan=${targetPlan}, Cycle=${billingCycle}, Amount=PKR ${amountPkr}, Payment=${paymentProvider} (${paymentRef.trim()})${restoredCounts ? `, Restored=${restoredCounts.products} products / ${restoredCounts.customers} customers` : ''}`,
          client_type: 'web',
        });
      }

      setResult({ licenseKey, isUpgrade: isUpgradeToOnline, restoredCounts });
      onSuccess?.(licenseKey, targetPlan, maxCounters);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process renewal/upgrade.');
    } finally {
      setLoading(false);
    }
  };

  const downloadLicenseFile = (): void => {
    if (!result) return;
    const content = JSON.stringify(
      {
        organization: orgName.trim(),
        email: email.trim().toLowerCase(),
        plan: targetPlan,
        billingCycle,
        licenseKey: result.licenseKey,
        issuedAt: new Date().toISOString(),
        issuer: 'Zenthropic Technologies (zenthropic.noreply@gmail.com)',
      },
      null,
      2,
    );
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${orgName.trim().replace(/\s+/g, '_') || 'martpos'}_license.lic`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-2xl mx-auto p-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl text-slate-900 dark:text-slate-100">
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-2.5">
          <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-600">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-black">License Renewal & Package Upgrade</h2>
            <p className="text-xs text-slate-500">Renew Offline Desktop license or upgrade to Cloud Supabase</p>
          </div>
        </div>
        {onBack && (
          <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800">
            <ArrowLeft className="w-3.5 h-3.5" /> Back
          </button>
        )}
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 text-xs font-medium">
          {error}
        </div>
      )}

      {result ? (
        <div className="space-y-4 p-5 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-bold text-sm">
            <CheckCircle2 className="w-5 h-5" />
            <span>
              {result.isUpgrade
                ? 'Package Upgraded & Local DB Restored to Supabase!'
                : 'License Renewed & Dispatched!'}
            </span>
          </div>
          <div className="p-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs break-all">
            {result.licenseKey}
          </div>
          {result.restoredCounts && (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Restored to Cloud: <strong>{result.restoredCounts.products}</strong> products and{' '}
              <strong>{result.restoredCounts.customers}</strong> customers.
            </p>
          )}
          <p className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
            <Mail className="w-3.5 h-3.5 text-amber-600" />
            License notification & audit logged for <strong>{email}</strong> via Zenthropic Technologies.
          </p>
          <button
            type="button"
            onClick={downloadLicenseFile}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs"
          >
            Download License File (.lic)
          </button>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold mb-1">Organization Name *</label>
              <input required value={orgName} onChange={(e) => setOrgName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" placeholder="e.g. Kings Mini Mart" />
            </div>
            <div>
              <label className="block font-bold mb-1">Registered Email *</label>
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" placeholder="owner@mart.com" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold mb-1">Target Package *</label>
              <select value={targetPlan} onChange={(e) => setTargetPlan(e.target.value as PlanId)} className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium">
                {SUBSCRIPTION_PLANS.filter((p) => p.id !== 'free_trial').map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.maxCounters ? `${p.maxCounters} Counter${p.maxCounters > 1 ? 's' : ''}` : '8+ Counters'})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Billing Cycle *</label>
              <select value={billingCycle} onChange={(e) => setBillingCycle(e.target.value as BillingCycle)} className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium">
                <option value="monthly">Monthly — PKR {planObj.monthlyPkr.toLocaleString()}</option>
                <option value="yearly">Yearly — PKR {planObj.yearlyPkr.toLocaleString()}</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block font-bold mb-1">Machine Code (Optional — leave blank for Web Cloud)</label>
              <input value={machineCode} onChange={(e) => setMachineCode(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs" placeholder="e.g. PC-XXXX (for Desktop binding)" />
            </div>
          </div>

          {isUpgradeToOnline && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
              <div className="flex items-center gap-2 font-bold text-amber-700 dark:text-amber-300">
                <Database className="w-4 h-4" />
                <span>DB Restore Required for Online Upgrade</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Export your local SQLite backup (.json) from Desktop Settings and upload it here to restore your products and customers into Supabase Cloud.
              </p>
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 cursor-pointer font-semibold">
                <Upload className="w-3.5 h-3.5 text-amber-600" />
                <span>{dbBackupFileName || 'Choose Local DB Backup (.json)'}</span>
                <input type="file" accept=".json" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold mb-1">Payment Method</label>
              <select value={paymentProvider} onChange={(e) => setPaymentProvider(e.target.value as PaymentProvider)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="jazzcash">JazzCash</option>
                <option value="easypaisa">EasyPaisa</option>
                <option value="bank_transfer">Bank Transfer / Raast</option>
                <option value="stripe">Card / Stripe</option>
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Transaction / Reference ID *</label>
              <input required value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" placeholder="TXN-987654" />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
            <span>
              {isUpgradeToOnline
                ? `Pay PKR ${amountPkr.toLocaleString()}, Upgrade & Restore DB`
                : `Pay PKR ${amountPkr.toLocaleString()} & Renew License`}
            </span>
          </button>
        </form>
      )}
    </div>
  );
}
