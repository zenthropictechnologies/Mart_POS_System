import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabaseClient.js';
import { verifyEnterpriseLicenseKey } from '../lib/licenseCrypto.js';

export const licensingRouter = Router();

// GET /api/v1/licensing/status
licensingRouter.get('/status', async (req: Request, res: Response) => {
  const orgId = req.orgId;
  if (!orgId) {
    res.status(400).json({ success: false, error: 'Missing x-org-id header' });
    return;
  }

  const [{ data: sub }, { data: counters }] = await Promise.all([
    supabase
      .from('subscriptions')
      .select('plan, status, trial_ends_at, max_counters')
      .eq('org_id', orgId)
      .maybeSingle(),
    supabase.from('counters').select('id').eq('org_id', orgId).eq('is_active', true),
  ]);

  const expiresAt = sub?.trial_ends_at ? new Date(sub.trial_ends_at).getTime() : Date.now() + 3 * 86400000;
  const daysRemaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 86400000));

  res.json({
    success: true,
    data: {
      orgId,
      plan: sub?.plan || 'single',
      status: sub?.status || 'active',
      daysRemaining,
      isExpired: sub?.status === 'expired' || sub?.status === 'cancelled',
      maxCounters: sub?.max_counters ?? 1,
      activeCounters: counters?.length ?? 1,
    },
  });
});

// POST /api/v1/licensing/activate-key (Tamper-proof Enterprise License Key — no JSON files)
const activateKeySchema = z.object({
  licenseKey: z.string().min(16),
  machineCode: z.string().min(6).optional(),
});

licensingRouter.post('/activate-key', async (req: Request, res: Response) => {
  const { licenseKey, machineCode } = activateKeySchema.parse(req.body);
  const check = verifyEnterpriseLicenseKey(licenseKey, machineCode);

  if (!check.valid || !check.payload) {
    res.status(403).json({
      success: false,
      error: check.reason || 'License verification failed.',
      code: 'LICENSE_INVALID',
    });
    return;
  }

  if (req.orgId && check.payload.orgId !== req.orgId) {
    res.status(403).json({
      success: false,
      error: 'Forbidden: license key belongs to a different organization.',
      code: 'LICENSE_ORG_MISMATCH',
    });
    return;
  }

  // Sync subscription state in Supabase
  await supabase
    .from('subscriptions')
    .update({
      plan: check.payload.plan,
      max_counters: check.payload.maxCounters,
      trial_ends_at: check.payload.expiresAt,
      status: 'active',
      updated_at: new Date().toISOString(),
    })
    .eq('org_id', check.payload.orgId);

  res.json({
    success: true,
    data: {
      valid: true,
      orgId: check.payload.orgId,
      plan: check.payload.plan,
      maxCounters: check.payload.maxCounters,
      expiresAt: check.payload.expiresAt,
      machineBound: Boolean(check.payload.machineCode),
    },
    message: 'Enterprise license key verified and activated.',
  });
});
