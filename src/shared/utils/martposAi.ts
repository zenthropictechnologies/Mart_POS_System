export interface AiProductInput {
  id: number | string;
  name: string;
  barcode?: string;
  stock_quantity: number;
  reorder_level?: number;
  cost_price_minor: number;
  selling_price_minor: number;
  is_active?: boolean;
}

export interface AiReorderSuggestion {
  name: string;
  currentStock: number;
  reorderLevel: number;
  suggestedOrderQty: number;
  estimatedMarginPct: number;
}

export interface AiSlowMover {
  name: string;
  stockQuantity: number;
  tiedCapitalPkr: number;
}

export interface AiInventoryReport {
  totalActiveSkus: number;
  lowStockCount: number;
  totalInventoryCostPkr: number;
  totalRetailValuePkr: number;
  reorderSuggestions: AiReorderSuggestion[];
  slowMovers: AiSlowMover[];
}

export function analyzeStoreInventoryML(products: AiProductInput[]): AiInventoryReport {
  const active = products.filter((p) => p.is_active !== false);

  const reorderSuggestions: AiReorderSuggestion[] = [];
  const slowMovers: AiSlowMover[] = [];
  let totalCostMinor = 0;
  let totalRetailMinor = 0;

  for (const p of active) {
    const stock = Math.max(0, Number(p.stock_quantity || 0));
    const threshold = Math.max(5, Number(p.reorder_level ?? 10));
    const cost = Math.max(0, Number(p.cost_price_minor || 0));
    const sell = Math.max(0, Number(p.selling_price_minor || 0));

    totalCostMinor += stock * cost;
    totalRetailMinor += stock * sell;

    if (stock <= threshold) {
      const marginPct = sell > 0 ? Math.round(((sell - cost) / sell) * 100) : 0;
      reorderSuggestions.push({
        name: p.name,
        currentStock: stock,
        reorderLevel: threshold,
        suggestedOrderQty: Math.max(threshold * 2 - stock, 10),
        estimatedMarginPct: marginPct,
      });
    } else if (stock >= threshold * 5 && cost > 0) {
      slowMovers.push({
        name: p.name,
        stockQuantity: stock,
        tiedCapitalPkr: Math.round((stock * cost) / 100),
      });
    }
  }

  reorderSuggestions.sort((a, b) => a.currentStock - b.currentStock);
  slowMovers.sort((a, b) => b.tiedCapitalPkr - a.tiedCapitalPkr);

  return {
    totalActiveSkus: active.length,
    lowStockCount: reorderSuggestions.length,
    totalInventoryCostPkr: Math.round(totalCostMinor / 100),
    totalRetailValuePkr: Math.round(totalRetailMinor / 100),
    reorderSuggestions: reorderSuggestions.slice(0, 8),
    slowMovers: slowMovers.slice(0, 5),
  };
}

function isRomanUrduQuery(text: string): boolean {
  return /\b(kya|kaise|kitne|kitna|hain|hai|kaun|dikhao|baray|chahiye|batao|karna|kro|do|zyada|kam|khatam)\b/i.test(
    text,
  );
}

export function answerMartPosAiQuestion(
  question: string,
  report: AiInventoryReport,
  storeName: string,
): string {
  const q = question.toLowerCase();
  const ur = isRomanUrduQuery(q);

  if (q.includes('low') || q.includes('reorder') || q.includes('khatam') || q.includes('kam')) {
    if (report.reorderSuggestions.length === 0) {
      return ur
        ? `${storeName} me is waqt koi bhi product low-stock nahi hai. Sab SKUs healthy stock par hain!`
        : `Great news! ${storeName} currently has zero low-stock items. All ${report.totalActiveSkus} active SKUs are above their reorder thresholds.`;
    }
    const top = report.reorderSuggestions
      .slice(0, 5)
      .map(
        (r) =>
          `• ${r.name}: ${r.currentStock} in stock (Threshold: ${r.reorderLevel}, Suggested Reorder: +${r.suggestedOrderQty} units, Est. Margin: ${r.estimatedMarginPct}%)`,
      )
      .join('\n');
    return ur
      ? `AI Reorder Forecast (${report.lowStockCount} items ko restock ki zaroorat hai):\n${top}`
      : `Smart Reorder Forecast — ${report.lowStockCount} SKU(s) need restocking soon:\n${top}`;
  }

  if (q.includes('slow') || q.includes('dead') || q.includes('capital') || q.includes('zyada')) {
    if (report.slowMovers.length === 0) {
      return ur
        ? 'Koi high-capital slow-moving stock detect nahi hua.'
        : 'No high-capital overstocked or slow-moving items were detected in your current inventory.';
    }
    const top = report.slowMovers
      .slice(0, 5)
      .map(
        (s) =>
          `• ${s.name}: ${s.stockQuantity} units on hand (PKR ${s.tiedCapitalPkr.toLocaleString()} capital tied up)`,
      )
      .join('\n');
    return ur
      ? `Overstocked / Slow-Moving Items:\n${top}`
      : `Overstocked / Slow-Moving Inventory Alert (Consider bundle promos or discounts):\n${top}`;
  }

  if (q.includes('value') || q.includes('profit') || q.includes('worth') || q.includes('summary') || q.includes('stock')) {
    const potentialProfit = report.totalRetailValuePkr - report.totalInventoryCostPkr;
    return ur
      ? `${storeName} AI Inventory Summary:\n• Active SKUs: ${report.totalActiveSkus}\n• Cost Value: PKR ${report.totalInventoryCostPkr.toLocaleString()}\n• Retail Value: PKR ${report.totalRetailValuePkr.toLocaleString()}\n• Estimated Gross Margin Pool: PKR ${potentialProfit.toLocaleString()}\n• Low-Stock Alerts: ${report.lowStockCount}`
      : `${storeName} — Live AI Inventory & Margin Summary:\n• Active SKUs: ${report.totalActiveSkus}\n• Total Cost Valuation: PKR ${report.totalInventoryCostPkr.toLocaleString()}\n• Total Retail Valuation: PKR ${report.totalRetailValuePkr.toLocaleString()}\n• Projected Gross Profit Pool: PKR ${potentialProfit.toLocaleString()}\n• Low-Stock Reorder Alerts: ${report.lowStockCount}`;
  }

  return ur
    ? `Main MartPOS AI hoon (${storeName}). Aap mujh se pooch sakte hain:\n• "Low stock items kaun se hain?"\n• "Reorder suggestions do"\n• "Slow moving stock dikhao"\n• "Inventory value aur profit summary do"`
    : `I am MartPOS AI for ${storeName}. You can ask me in English or Roman Urdu about:\n• Which items are low in stock or need reordering?\n• Which slow-moving items are tying up capital?\n• What is my total inventory value and projected profit margin?`;
}
