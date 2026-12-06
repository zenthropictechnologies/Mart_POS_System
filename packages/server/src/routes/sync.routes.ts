import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabaseClient.js';

export const syncRouter = Router();

const syncBatchSchema = z.object({
  counterCode: z.string().default('counter-1'),
  counterName: z.string().default('Counter 1'),
  counterType: z.enum(['desktop', 'web']).default('desktop'),
  deviceFingerprint: z.string().optional(),
  products: z
    .array(
      z.object({
        localId: z.number().int().optional(),
        name: z.string(),
        sku: z.string().optional(),
        barcode: z.string(),
        category: z.string().optional(),
        costPriceMinor: z.number().int().nonnegative(),
        sellingPriceMinor: z.number().int().positive(),
        stockQuantity: z.number().int(),
        isActive: z.boolean().default(true),
      })
    )
    .optional(),
  sales: z
    .array(
      z.object({
        invoiceNumber: z.string(),
        subtotalMinor: z.number().int().nonnegative(),
        taxMinor: z.number().int().nonnegative().default(0),
        discountMinor: z.number().int().nonnegative().default(0),
        grandTotalMinor: z.number().int().nonnegative(),
        tenderType: z.string().default('CASH'),
        tenderedMinor: z.number().int().nonnegative().default(0),
        changeMinor: z.number().int().nonnegative().default(0),
        customerName: z.string().optional(),
        items: z.array(z.unknown()).default([]),
        createdAt: z.string().optional(),
      })
    )
    .optional(),
});

// POST /api/v1/sync/push (Desktop or Web pushes local delta to Supabase Cloud)
syncRouter.post('/push', async (req: Request, res: Response) => {
  const orgId = req.orgId!;
  const input = syncBatchSchema.parse(req.body);

  // 1. Register / heartbeat this counter
  await supabase.from('counters').upsert(
    {
      org_id: orgId,
      counter_code: input.counterCode,
      counter_name: input.counterName,
      counter_type: input.counterType,
      device_fingerprint: input.deviceFingerprint ?? null,
      is_active: true,
      last_heartbeat: new Date().toISOString(),
    },
    { onConflict: 'org_id,counter_code' }
  );

  let productsSynced = 0;
  let salesSynced = 0;

  // 2. Upsert products
  if (input.products && input.products.length > 0) {
    const rows = input.products.map((p) => ({
      org_id: orgId,
      local_id: p.localId ?? null,
      name: p.name,
      sku: p.sku ?? null,
      barcode: p.barcode,
      category: p.category ?? 'General',
      cost_price_minor: p.costPriceMinor,
      selling_price_minor: p.sellingPriceMinor,
      stock_quantity: p.stockQuantity,
      is_active: p.isActive,
      updated_at: new Date().toISOString(),
    }));

    const { error } = await supabase
      .from('cloud_products')
      .upsert(rows, { onConflict: 'org_id,barcode' });

    if (!error) productsSynced = rows.length;
  }

  // 3. Upsert sales
  if (input.sales && input.sales.length > 0) {
    const rows = input.sales.map((s) => ({
      org_id: orgId,
      counter_code: input.counterCode,
      invoice_number: s.invoiceNumber,
      subtotal_minor: s.subtotalMinor,
      tax_minor: s.taxMinor,
      discount_minor: s.discountMinor,
      grand_total_minor: s.grandTotalMinor,
      tender_type: s.tenderType,
      tendered_minor: s.tenderedMinor,
      change_minor: s.changeMinor,
      customer_name: s.customerName ?? null,
      items: s.items,
      created_at: s.createdAt ?? new Date().toISOString(),
    }));

    const { error } = await supabase
      .from('cloud_sales')
      .upsert(rows, { onConflict: 'org_id,invoice_number' });

    if (!error) salesSynced = rows.length;
  }

  res.json({
    success: true,
    data: {
      orgId,
      counterCode: input.counterCode,
      productsSynced,
      salesSynced,
      syncedAt: new Date().toISOString(),
    },
  });
});

// GET /api/v1/sync/pull (Pull latest cloud catalog & active counters for this org)
syncRouter.get('/pull', async (req: Request, res: Response) => {
  const orgId = req.orgId!;
  const since = typeof req.query.since === 'string' ? req.query.since : undefined;

  let productsQuery = supabase
    .from('cloud_products')
    .select('*')
    .eq('org_id', orgId)
    .order('updated_at', { ascending: false });

  if (since) {
    productsQuery = productsQuery.gte('updated_at', since);
  }

  const [{ data: products }, { data: counters }] = await Promise.all([
    productsQuery,
    supabase.from('counters').select('*').eq('org_id', orgId).eq('is_active', true),
  ]);

  res.json({
    success: true,
    data: {
      products: products ?? [],
      counters: counters ?? [],
      pulledAt: new Date().toISOString(),
    },
  });
});

// GET /api/v1/sync/counters (List all counters registered for this mart)
syncRouter.get('/counters', async (req: Request, res: Response) => {
  const orgId = req.orgId!;
  const { data, error } = await supabase
    .from('counters')
    .select('*')
    .eq('org_id', orgId)
    .order('counter_code', { ascending: true });

  if (error) {
    res.json({
      success: true,
      source: 'fallback',
      data: [
        { counter_code: 'counter-1', counter_name: 'Counter 1 - Main', counter_type: 'desktop', is_active: true },
      ],
    });
    return;
  }

  res.json({ success: true, source: 'supabase', data: data ?? [] });
});
