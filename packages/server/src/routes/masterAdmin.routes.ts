import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabaseClient.js';
import { generateEnterpriseLicenseKey } from '../lib/licenseCrypto.js';

export const masterAdminRouter = Router();

// GET /api/v1/master-admin/organizations (View all marts, plans, and counter counts)
masterAdminRouter.get('/organizations', async (_req: Request, res: Response) => {
  const { data: orgs, error } = await supabase
    .from('organizations')
    .select('id, name, owner_email, contact_phone, city, status, created_at')
    .order('created_at', { ascending: false });

  if (error || !orgs) {
    res.json({
      success: true,
      source: 'supabase_empty',
      warning: error?.message,
      totalMarts: 0,
      totalActiveCounters: 0,
      data: [],
    });
    return;
  }

  const [{ data: subs }, { data: counters }] = await Promise.all([
    supabase.from('subscriptions').select('org_id, plan, status, trial_ends_at, max_counters'),
    supabase.from('counters').select('org_id, is_active'),
  ]);

  const enriched = orgs.map((org) => {
    const sub = subs?.find((s) => s.org_id === org.id);
    const orgCounters = (counters ?? []).filter((c) => c.org_id === org.id && c.is_active !== false);
    return {
      orgId: org.id,
      name: org.name,
      ownerEmail: org.owner_email || '—',
      phone: org.contact_phone || '—',
      city: org.city || '—',
      plan: sub?.plan || 'single',
      status: org.status === 'SUSPENDED' ? 'SUSPENDED' : sub?.status?.toUpperCase() || org.status || 'ACTIVE',
      maxCounters: sub?.max_counters ?? 1,
      countersCount: orgCounters.length || 1,
      trialEndsAt: sub?.trial_ends_at || null,
      createdAt: org.created_at,
    };
  });

  const totalActiveCounters = enriched.reduce((sum, m) => sum + m.countersCount, 0);

  res.json({
    success: true,
    source: 'supabase',
    totalMarts: enriched.length,
    totalActiveCounters,
    data: enriched,
  });
});

// POST /api/v1/master-admin/organizations/:orgId/issue-license (Dynamic Enterprise Key — No JSON)
const issueLicenseSchema = z.object({
  plan: z.enum(['single', 'three_counters', 'six_counters', 'custom']),
  maxCounters: z.number().int().min(1).max(500),
  durationDays: z.number().int().min(1).max(3650).default(365),
  machineCode: z.string().optional(),
});

masterAdminRouter.post('/organizations/:orgId/issue-license', async (req: Request, res: Response) => {
  const orgId = String(req.params.orgId);
  const input = issueLicenseSchema.parse(req.body);
  const expiresAt = new Date(Date.now() + input.durationDays * 86400000).toISOString();

  const licenseKey = generateEnterpriseLicenseKey({
    orgId,
    plan: input.plan,
    maxCounters: input.maxCounters,
    expiresAt,
    machineCode: input.machineCode?.trim() || undefined,
    issuedAt: new Date().toISOString(),
  });

  await supabase
    .from('subscriptions')
    .update({
      plan: input.plan,
      max_counters: input.maxCounters,
      trial_ends_at: expiresAt,
      status: 'active',
      updated_at: new Date().toISOString(),
    })
    .eq('org_id', orgId);

  res.json({
    success: true,
    data: {
      orgId,
      licenseKey,
      plan: input.plan,
      maxCounters: input.maxCounters,
      expiresAt,
    },
    message: 'Signed enterprise license key issued.',
  });
});

// POST /api/v1/master-admin/organizations/:orgId/revoke
masterAdminRouter.post('/organizations/:orgId/revoke', async (req: Request, res: Response) => {
  const orgId = String(req.params.orgId);
  const { error } = await supabase
    .from('organizations')
    .update({ status: 'SUSPENDED', updated_at: new Date().toISOString() })
    .eq('id', orgId);

  await supabase
    .from('subscriptions')
    .update({ status: 'cancelled', updated_at: new Date().toISOString() })
    .eq('org_id', orgId);

  if (error) {
    res.status(400).json({ success: false, error: error.message });
    return;
  }

  res.json({ success: true, message: `Organization ${orgId} suspended & license revoked.` });
});

// POST /api/v1/master-admin/organizations/:orgId/extend-trial
masterAdminRouter.post('/organizations/:orgId/extend-trial', async (req: Request, res: Response) => {
  const orgId = String(req.params.orgId);
  const days = Number(req.body?.days ?? 7);
  const newEnd = new Date(Date.now() + days * 86400000).toISOString();

  const { error } = await supabase
    .from('subscriptions')
    .update({ trial_ends_at: newEnd, status: 'active', updated_at: new Date().toISOString() })
    .eq('org_id', orgId);

  if (error) {
    res.status(400).json({ success: false, error: error.message });
    return;
  }

  res.json({
    success: true,
    message: `Trial for ${orgId} extended by ${days} days.`,
    trialEndsAt: newEnd,
  });
});

// POST /api/v1/master-admin/organizations/:orgId/plan
const updatePlanSchema = z.object({
  plan: z.enum(['single', 'three_counters', 'six_counters', 'custom']),
  maxCounters: z.number().int().min(1).max(500),
  status: z.enum(['active', 'expired', 'cancelled']).default('active'),
});

masterAdminRouter.post('/organizations/:orgId/plan', async (req: Request, res: Response) => {
  const orgId = String(req.params.orgId);
  const input = updatePlanSchema.parse(req.body);

  const { error } = await supabase
    .from('subscriptions')
    .update({
      plan: input.plan,
      max_counters: input.maxCounters,
      status: input.status,
      updated_at: new Date().toISOString(),
    })
    .eq('org_id', orgId);

  if (error) {
    res.status(400).json({ success: false, error: error.message });
    return;
  }

  res.json({
    success: true,
    message: `Updated ${orgId} to ${input.plan} (${input.maxCounters} counters).`,
  });
});
