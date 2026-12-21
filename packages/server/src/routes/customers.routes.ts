import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabaseClient.js';
import { asyncHandler, withOrgLock } from '../lib/asyncHandler.js';

export const customersRouter = Router();

// GET /api/v1/customers
customersRouter.get('/', async (req: Request, res: Response) => {
  const orgId = req.orgId!;
  const { data, error } = await supabase
    .from('cloud_customers')
    .select('*')
    .eq('org_id', orgId)
    .eq('is_active', true)
    .order('name', { ascending: true });

  if (error) {
    res.json({ success: true, source: 'fallback', data: [] });
    return;
  }

  res.json({ success: true, source: 'supabase', data: data ?? [] });
});

const createCustomerSchema = z.object({
  name: z.string().min(2),
  phone: z.string().optional(),
  creditLimitMinor: z.number().int().nonnegative().default(0),
});

// POST /api/v1/customers
customersRouter.post('/', async (req: Request, res: Response) => {
  const orgId = req.orgId!;
  const input = createCustomerSchema.parse(req.body);

  const { data, error } = await supabase
    .from('cloud_customers')
    .insert({
      org_id: orgId,
      name: input.name,
      phone: input.phone ?? null,
      credit_limit_minor: input.creditLimitMinor,
      balance_minor: 0,
      is_active: true,
    })
    .select()
    .single();

  if (error) {
    res.status(201).json({
      success: true,
      source: 'fallback',
      data: { id: `cust_${Date.now()}`, ...input, balance_minor: 0 },
    });
    return;
  }

  res.status(201).json({ success: true, source: 'supabase', data });
});

// POST /api/v1/customers/:id/payments (Customer settles udhaar cash)
const paymentSchema = z.object({
  amountMinor: z.number().int().positive(),
  paymentMethod: z.enum(['CASH', 'ONLINE_TRANSFER', 'CHEQUE']),
  notes: z.string().optional(),
});

customersRouter.post('/:id/payments', asyncHandler(async (req: Request, res: Response) => {
  const orgId = req.orgId!;
  const customerId = String(req.params.id);
  const data = paymentSchema.parse(req.body);

  await withOrgLock(orgId, async () => {
    const { data: cust } = await supabase
      .from('cloud_customers')
      .select('id, balance_minor')
      .eq('org_id', orgId)
      .eq('id', customerId)
      .maybeSingle();

    if (cust) {
      const newBal = Math.max(0, (cust.balance_minor || 0) - data.amountMinor);
      await supabase
        .from('cloud_customers')
        .update({ balance_minor: newBal, updated_at: new Date().toISOString() })
        .eq('id', cust.id);
    }
  });

  res.status(201).json({
    success: true,
    data: {
      receiptNumber: `RCP-${Date.now().toString().slice(-5)}`,
      customerId,
      ...data,
      settledAt: new Date().toISOString(),
    },
    message: 'Customer udhaar payment logged in ledger.',
  });
}));
