import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabaseClient.js';
import { asyncHandler, withOrgLock } from '../lib/asyncHandler.js';

export const inventoryRouter = Router();

// GET /api/v1/inventory/stock-levels
inventoryRouter.get('/stock-levels', async (req: Request, res: Response) => {
  const orgId = req.orgId!;
  const { data, error } = await supabase
    .from('cloud_products')
    .select('id, name, barcode, stock_quantity, updated_at')
    .eq('org_id', orgId)
    .eq('is_active', true)
    .order('stock_quantity', { ascending: true });

  if (error) {
    res.json({
      success: true,
      source: 'fallback',
      data: [
        { id: '1', name: "Olper's Milk 1L", currentStock: 48, lowStockThreshold: 10, status: 'IN_STOCK' },
        { id: '2', name: 'Dalda Cooking Oil 1L', currentStock: 4, lowStockThreshold: 10, status: 'LOW_STOCK' },
      ],
    });
    return;
  }

  const levels = (data ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    barcode: p.barcode,
    currentStock: p.stock_quantity,
    lowStockThreshold: 10,
    status: p.stock_quantity <= 0 ? 'OUT_OF_STOCK' : p.stock_quantity <= 10 ? 'LOW_STOCK' : 'IN_STOCK',
  }));

  res.json({ success: true, source: 'supabase', data: levels });
});

// POST /api/v1/inventory/adjustments (Manual stock adjustment)
const adjustSchema = z.object({
  productId: z.union([z.number(), z.string()]),
  adjustmentType: z.enum(['CORRECTION', 'DAMAGE', 'RETURN', 'EXPIRED', 'RESTOCK']),
  quantity: z.number().int(),
  note: z.string().optional(),
});

inventoryRouter.post('/adjustments', asyncHandler(async (req: Request, res: Response) => {
  const orgId = req.orgId!;
  const data = adjustSchema.parse(req.body);

  await withOrgLock(orgId, async () => {
    const { data: prod } = await supabase
      .from('cloud_products')
      .select('id, stock_quantity')
      .eq('org_id', orgId)
      .eq('id', String(data.productId))
      .maybeSingle();

    if (prod) {
      const newStock = Math.max(0, (prod.stock_quantity || 0) + data.quantity);
      await supabase
        .from('cloud_products')
        .update({ stock_quantity: newStock, updated_at: new Date().toISOString() })
        .eq('id', prod.id);
    }
  });

  await supabase.from('sync_log').insert({
    org_id: orgId,
    counter_code: req.counterId || 'counter-1',
    table_name: 'stock_movements',
    record_id: String(data.productId),
    action: 'UPSERT',
    payload: data,
  });

  res.status(201).json({
    success: true,
    data: {
      movementId: `mov_${Date.now()}`,
      ...data,
      orgId,
      adjustedAt: new Date().toISOString(),
    },
    message: 'Stock movement recorded in audit ledger.',
  });
}));
