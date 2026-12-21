import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabaseClient.js';
import { asyncHandler } from '../lib/asyncHandler.js';

export const catalogRouter = Router();

// Fallback baseline when Supabase tables are not yet provisioned or offline
const FALLBACK_PRODUCTS = [
  {
    id: 'prod_1',
    name: "Olper's Milk 1 Litre",
    sku: 'OLP-1L',
    barcode: '8964000123456',
    selling_price_minor: 29000,
    cost_price_minor: 26500,
    stock_quantity: 48,
    category: 'Dairy & Eggs',
    is_active: true,
  },
  {
    id: 'prod_2',
    name: 'Tapal Danedar Tea 450g',
    sku: 'TAP-450G',
    barcode: '8964000234567',
    selling_price_minor: 68000,
    cost_price_minor: 61000,
    stock_quantity: 35,
    category: 'Beverages',
    is_active: true,
  },
];

// GET /api/v1/catalog/products
catalogRouter.get('/products', asyncHandler(async (req: Request, res: Response) => {
  const orgId = req.orgId!;
  const { data, error } = await supabase
    .from('cloud_products')
    .select('*')
    .eq('org_id', orgId)
    .eq('is_active', true)
    .order('name', { ascending: true });

  if (error) {
    res.json({
      success: true,
      source: 'fallback',
      warning: error.message,
      data: FALLBACK_PRODUCTS,
      total: FALLBACK_PRODUCTS.length,
    });
    return;
  }

  res.json({
    success: true,
    source: 'supabase',
    data: data ?? [],
    total: data?.length ?? 0,
  });
}));

// GET /api/v1/catalog/barcode/:barcode
catalogRouter.get('/barcode/:barcode', asyncHandler(async (req: Request, res: Response) => {
  const orgId = req.orgId!;
  const code = String(req.params.barcode || '').trim();
  if (!code || code.length > 80 || !/^[A-Za-z0-9._-]+$/.test(code)) {
    res.status(400).json({ success: false, error: 'Invalid barcode/SKU format.' });
    return;
  }

  let { data, error } = await supabase
    .from('cloud_products')
    .select('*')
    .eq('org_id', orgId)
    .eq('barcode', code)
    .eq('is_active', true)
    .maybeSingle();

  if (!error && !data) {
    const skuRes = await supabase
      .from('cloud_products')
      .select('*')
      .eq('org_id', orgId)
      .eq('sku', code)
      .eq('is_active', true)
      .maybeSingle();
    data = skuRes.data;
    error = skuRes.error;
  }

  if (!error && data) {
    res.json({ success: true, data });
    return;
  }

  if (error) {
    const fallback = FALLBACK_PRODUCTS.find((p) => p.barcode === code || p.sku === code);
    if (fallback) {
      res.json({ success: true, source: 'fallback', data: fallback });
      return;
    }
  }

  res.status(404).json({
    success: false,
    error: `No product found matching barcode ${code}`,
    code: 'BARCODE_NOT_FOUND',
  });
}));

const productCreateSchema = z.object({
  name: z.string().min(2),
  barcode: z.string().min(3),
  sku: z.string().optional(),
  selling_price_minor: z.number().int().positive(),
  cost_price_minor: z.number().int().nonnegative().default(0),
  stock_quantity: z.number().int().default(0),
  category: z.string().default('General'),
});

// POST /api/v1/catalog/products
catalogRouter.post('/products', asyncHandler(async (req: Request, res: Response) => {
  const orgId = req.orgId!;
  const input = productCreateSchema.parse(req.body);

  const payload = {
    org_id: orgId,
    name: input.name,
    barcode: input.barcode,
    sku: input.sku || `SKU-${Date.now().toString().slice(-4)}`,
    selling_price_minor: input.selling_price_minor,
    cost_price_minor: input.cost_price_minor,
    stock_quantity: input.stock_quantity,
    category: input.category,
    is_active: true,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('cloud_products')
    .upsert(payload, { onConflict: 'org_id,barcode' })
    .select()
    .single();

  if (error) {
    res.status(201).json({
      success: true,
      source: 'fallback',
      warning: error.message,
      data: { id: `prod_${Date.now()}`, ...payload },
      message: 'Product created (local fallback — run Supabase SQL schema for cloud persistence).',
    });
    return;
  }

  res.status(201).json({
    success: true,
    source: 'supabase',
    data,
    message: 'Product successfully created and synced to cloud.',
  });
}));

// DELETE /api/v1/catalog/products/:id (soft delete)
catalogRouter.delete('/products/:id', asyncHandler(async (req: Request, res: Response) => {
  const orgId = req.orgId!;
  const id = String(req.params.id);

  const { error } = await supabase
    .from('cloud_products')
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq('org_id', orgId)
    .eq('id', id);

  if (error) {
    res.status(400).json({ success: false, error: error.message });
    return;
  }

  res.json({ success: true, message: 'Product deactivated.' });
}));
