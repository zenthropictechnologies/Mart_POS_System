import initSqlJs from 'sql.js';

type RowObj = Record<string, unknown>;

function queryTable(db: { exec: (sql: string) => Array<{ columns: string[]; values: unknown[][] }> }, sql: string): RowObj[] {
  try {
    const res = db.exec(sql);
    if (!res || res.length === 0) return [];
    const { columns, values } = res[0]!;
    return values.map((row) => {
      const obj: RowObj = {};
      columns.forEach((col, i) => {
        obj[col] = row[i];
      });
      return obj;
    });
  } catch {
    return [];
  }
}

export async function parseSqliteBackupToTables(bytes: Uint8Array): Promise<Record<string, unknown>> {
  const SQL = await initSqlJs({
    locateFile: () => '/sql-wasm.wasm',
  });
  const db = new SQL.Database(bytes);

  try {
    const categories = queryTable(db, 'SELECT * FROM categories').map((c) => ({
      ...c,
      is_active: Boolean(c.is_active ?? 1),
    }));
    const brands = queryTable(db, 'SELECT * FROM brands').map((b) => ({
      ...b,
      is_active: Boolean(b.is_active ?? 1),
    }));
    const units = queryTable(db, 'SELECT * FROM units').map((u) => ({
      ...u,
      is_active: Boolean(u.is_active ?? 1),
    }));

    const rawProducts = queryTable(db, 'SELECT * FROM products');
    const rawVariants = queryTable(db, 'SELECT * FROM product_variants');
    const rawBarcodes = queryTable(db, 'SELECT * FROM barcodes');
    const rawLots = queryTable(db, 'SELECT * FROM stock_lots');

    const catMap = new Map(categories.map((c) => [Number((c as RowObj).id), String((c as RowObj).name ?? '')]));
    const brandMap = new Map(brands.map((b) => [Number((b as RowObj).id), String((b as RowObj).name ?? '')]));
    const unitMap = new Map(units.map((u) => [Number((u as RowObj).id), u as RowObj]));

    const stockByVariant = new Map<number, number>();
    for (const lot of rawLots) {
      const vid = Number(lot.variant_id ?? 0);
      const qty = Number(lot.quantity_remaining ?? lot.quantity ?? 0);
      if (vid > 0) stockByVariant.set(vid, (stockByVariant.get(vid) ?? 0) + qty);
    }

    const barcodesByVariant = new Map<number, RowObj[]>();
    for (const bc of rawBarcodes) {
      const vid = Number(bc.variant_id ?? 0);
      if (!barcodesByVariant.has(vid)) barcodesByVariant.set(vid, []);
      barcodesByVariant.get(vid)!.push({
        ...bc,
        is_primary: Boolean(bc.is_primary ?? 1),
        is_active: Boolean(bc.is_active ?? 1),
      });
    }

    const products = rawProducts.map((p) => {
      const pid = Number(p.id);
      const variants = rawVariants
        .filter((v) => Number(v.product_id) === pid)
        .map((v) => {
          const vid = Number(v.id);
          const u = unitMap.get(Number(v.unit_id));
          return {
            ...v,
            unit_name: u?.name ?? 'Piece',
            unit_abbreviation: u?.abbreviation ?? 'pc',
            unit_decimals: u?.decimals ?? 0,
            available_stock: stockByVariant.get(vid) ?? 0,
            is_active: Boolean(v.is_active ?? 1),
            barcodes: barcodesByVariant.get(vid) ?? [],
          };
        });
      return {
        ...p,
        category_name: catMap.get(Number(p.category_id)) ?? null,
        brand_name: p.brand_id ? (brandMap.get(Number(p.brand_id)) ?? null) : null,
        is_active: Boolean(p.is_active ?? 1),
        variants,
        variant_count: variants.length,
      };
    });

    const customers = queryTable(db, 'SELECT * FROM customers').map((c) => ({
      ...c,
      is_active: Boolean(c.is_active ?? 1),
    }));
    const suppliers = queryTable(db, 'SELECT * FROM suppliers').map((s) => ({
      ...s,
      is_active: Boolean(s.is_active ?? 1),
    }));
    const sales = queryTable(db, 'SELECT * FROM sales');
    const purchases = queryTable(db, 'SELECT * FROM purchases');
    const returns = queryTable(db, 'SELECT * FROM returns');
    const expense_categories = queryTable(db, 'SELECT * FROM expense_categories').map((e) => ({
      ...e,
      is_active: Boolean(e.is_active ?? 1),
    }));
    const expenses = queryTable(db, 'SELECT * FROM expenses');
    const cash_sessions = queryTable(db, 'SELECT * FROM cash_sessions');

    const settingsRows = queryTable(db, 'SELECT key, value FROM settings');
    const settings: Record<string, string> = {};
    for (const s of settingsRows) {
      if (typeof s.key === 'string') settings[s.key] = String(s.value ?? '');
    }

    return {
      categories,
      brands,
      units,
      products,
      customers,
      suppliers,
      sales,
      purchases,
      returns,
      expense_categories,
      expenses,
      cash_sessions,
      settings,
    };
  } finally {
    db.close();
  }
}
