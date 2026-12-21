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
  return /\b(kya|kaise|kitne|kitna|hain|hai|kaun|dikhao|baray|chahiye|batao|karna|kro|do|zyada|kam|khatam|sikhao|chala|chalana|poora|pura|sab|samjhao|madad|banao|lagao)\b/i.test(
    text,
  );
}

export interface AiStoreTelemetry {
  todaySalesPkr: number;
  todayCount: number;
  monthSalesPkr: number;
  monthCount: number;
  monthProfitPkr: number;
  monthExpensesPkr: number;
  receivablesPkr: number;
  payablesPkr: number;
  monthReturnsPkr: number;
}

export function answerMartPosAiQuestion(
  question: string,
  report: AiInventoryReport,
  storeName: string,
  telemetry?: AiStoreTelemetry,
): string {
  const q = question.toLowerCase();
  const ur = isRomanUrduQuery(q);

  if (
    q.includes('sikhao') ||
    q.includes('guide') ||
    q.includes('how to use') ||
    q.includes('tutorial') ||
    q.includes('chalana') ||
    q.includes('poora software') ||
    q.includes('pura software') ||
    q.includes('samjhao') ||
    q.includes('workflow') ||
    q.includes('help') ||
    q.includes('madad')
  ) {
    return ur
      ? `${storeName} — MartPOS Complete Software Guide (Step-by-Step):\n` +
          `1. Dashboard: Rozana ki Sales, Profit, Low-Stock Alerts aur AI Copilot yahan dekhein.\n` +
          `2. Products & Barcodes: Products me item + variants (cost/selling price, min stock alert) add karein, aur Barcode Labels se 50x25mm stickers print karein.\n` +
          `3. Purchases & Suppliers: Supplier add kar ke Purchase Order (PO) banayein — stock automatic inventory me barh jayega aur supplier payable ledger update hoga.\n` +
          `4. POS / Billing: Barcode scan karein (ya Add Manual use karein), Hold Bill se customer hold karein, discount lagayein, aur Cash/Card/Split/Khata payment complete kar ke 80mm thermal receipt print karein.\n` +
          `5. Customers / Khata: Udhar wale customers ki credit limit aur recovery installments track karein.\n` +
          `6. Returns & Exchanges: Invoice search kar ke partial/full return ya item exchange process karein (proportional bill discount automatic adjust hota hai).\n` +
          `7. Cash Management & Expenses: Har shift start par Opening Cash dein, daily expenses record karein, aur shift end par Closing Cash + Z-Report verify karein.\n` +
          `8. Reports & Audit Trail: 7 Financial Reports (Sales, Purchases, Inventory Valuation, Stock Movements, Payables, Khata, Profit) CSV/Print export karein.\n` +
          `9. Users, Backup & License: Users & Roles se Cashier/Manager/Finance ke screen permissions aur counter limit set karein; Settings se .db/.json Backup & License manage karein.`
      : `${storeName} — Complete MartPOS Operational Guide:\n` +
          `1. Dashboard: Monitor live daily/monthly sales, gross profit, low-stock alerts, and open the AI Business Copilot.\n` +
          `2. Products & Barcode Labels: Create products with variants, cost/selling prices, and low-stock thresholds; print 50x25mm barcode stickers from Barcode Labels.\n` +
          `3. Suppliers & Purchases: Record supplier POs to auto-increment inventory stock lots and update supplier payables.\n` +
          `4. POS / Billing: Scan barcodes or add items manually, hold/resume bills, apply item or bill discounts, accept Cash/Card/Split/Khata payments, and print 80mm receipts.\n` +
          `5. Customers / Khata: Manage customer credit limits and record installment recoveries.\n` +
          `6. Returns & Exchanges: Process full/partial returns or exchanges with automatic proportional bill-discount math.\n` +
          `7. Cash Shifts & Expenses: Open/close cash register shifts, log store expenses, and reconcile expected vs counted cash.\n` +
          `8. Reports & Audit Trail: Export 7 financial & inventory reports (CSV/HTML) and review every user action in Audit Trail.\n` +
          `9. Users, Backup & Licensing: Configure 4 RBAC roles with live screen permissions, export org-bound backups, and manage licenses in Settings.`;
  }

  if (
    q.includes('pos') ||
    q.includes('bill') ||
    q.includes('checkout') ||
    q.includes('scan') ||
    q.includes('hold') ||
    q.includes('receipt') ||
    q.includes('sticker') ||
    q.includes('barcode')
  ) {
    return ur
      ? `POS Billing & Barcode Guide (${storeName}):\n` +
          `• Fast Scan: POS screen par barcode scan karein (ya naam search karein). Out-of-stock item ke liye "Add Manual" use karein.\n` +
          `• Hold Bill: Agar customer aur saman lene jaye to "Hold Bill" dabayein aur baad me resume karein.\n` +
          `• Payment: Cash, Card, Split Payment, ya Customer Khata select karein — invoice INV-YYYYMMDD... number automatic generate hoga.\n` +
          `• Barcode Stickers: Left menu > "Barcode Labels" me product select kar ke 50x25mm thermal sticker queue print karein.`
      : `POS Billing & Barcode Workflow (${storeName}):\n` +
          `• Scan & Cart: Scan any primary/secondary barcode or search by name. Use "Add Manual" for override items.\n` +
          `• Hold & Resume: Park active carts with "Hold Bill" and serve the next customer without losing items.\n` +
          `• Checkout: Apply item/bill discounts and complete Cash, Card, Split, or Khata tenders with instant 80mm thermal printing.\n` +
          `• Barcode Labels: Queue and print 50x25mm thermal stickers directly from the Barcode Labels module.`;
  }

  if (
    q.includes('cash') ||
    q.includes('shift') ||
    q.includes('drawer') ||
    q.includes('khata') ||
    q.includes('receivable') ||
    q.includes('payable') ||
    q.includes('supplier') ||
    q.includes('udhar') ||
    q.includes('return') ||
    q.includes('exchange')
  ) {
    if (telemetry && (q.includes('khata') || q.includes('receivable') || q.includes('payable') || q.includes('udhar') || q.includes('return'))) {
      return ur
        ? `${storeName} — Khata & Payables Summary:\n• Customer Receivables (Lena): PKR ${telemetry.receivablesPkr.toLocaleString()}\n• Supplier Payables (Dena): PKR ${telemetry.payablesPkr.toLocaleString()}\n• Monthly Returns: PKR ${telemetry.monthReturnsPkr.toLocaleString()}\n\nGuide: Customers/Khata me ja kar customer ka credit limit set karein aur "Collect Payment" se qist (installment) receive karein. Returns & Exchanges se invoice number par return ya exchange karein.`
        : `${storeName} — Khata & Payables Briefing:\n• Customer Receivables: PKR ${telemetry.receivablesPkr.toLocaleString()}\n• Supplier Payables: PKR ${telemetry.payablesPkr.toLocaleString()}\n• Returns This Month: PKR ${telemetry.monthReturnsPkr.toLocaleString()}\n\nWorkflow: Set customer credit limits & collect installments under Customers/Khata, or process invoice-linked returns/exchanges under Returns.`;
    }
    return ur
      ? `Cash Shift, Khata & Returns Guide (${storeName}):\n• Cash Management: Din shuru karne se pehle Shift Open karein (Opening Float), din me Cash In/Out aur Expenses darj karein, aur raat ko Shift Close par expected vs actual cash match karein.\n• Returns & Exchanges: Returns page par invoice select karein — resalable items stock me wapas add ho jate hain aur damaged items alag track hote hain.`
      : `Cash Shift, Khata & Returns Workflow (${storeName}):\n• Cash Management: Open a shift before billing, log Cash In/Out & Expenses during the day, and reconcile Closing Cash at shift end.\n• Returns & Exchanges: Select any invoice to return resalable/damaged items or exchange for replacement items with exact price-difference math.`;
  }

  if (
    q.includes('backup') ||
    q.includes('restore') ||
    q.includes('user') ||
    q.includes('role') ||
    q.includes('permission') ||
    q.includes('license') ||
    q.includes('setting')
  ) {
    return ur
      ? `Users, Backup & License Guide (${storeName}):\n• Users & Roles: Admin yahan se Manager, Cashier, aur Finance accounts bana sakta hai, har user ki screens (permissions) control kar sakta hai, aur Cashier ko specific Counter par bind kar sakta hai.\n• Backup & Restore (Settings): Apne store ka complete .db / .json backup export karein. Security rule: kisi aur organization ka backup restore nahi ho sakta (org-bound).\n• License: Settings > Software License se apna active plan, counter limit, aur renewal manage karein.`
      : `Users, Backup & Licensing Guide (${storeName}):\n• Users & Roles: Create Manager, Cashier, and Finance accounts, toggle screen-level permissions (live-enforced), and bind Cashiers to specific counters.\n• Backup & Restore (Settings): Export/restore .db SQLite or JSON snapshots. Cross-organization restores are strictly blocked.\n• Software License: View active plan, counter limits, and renew or activate signed license keys under Settings.`;
  }

  if (q.includes('sale') || q.includes('today') || q.includes('month') || q.includes('revenue') || q.includes('profit') || q.includes('expense')) {
    const potentialProfit = report.totalRetailValuePkr - report.totalInventoryCostPkr;
    if (telemetry) {
      const netOperating = telemetry.monthProfitPkr - telemetry.monthExpensesPkr;
      return ur
        ? `${storeName} — Live Sales & Profit Briefing:\n• Aaj ki Sales: PKR ${telemetry.todaySalesPkr.toLocaleString()} (${telemetry.todayCount} invoices)\n• Is Mahine ki Sales: PKR ${telemetry.monthSalesPkr.toLocaleString()} (${telemetry.monthCount} invoices)\n• Gross Profit: PKR ${telemetry.monthProfitPkr.toLocaleString()}\n• Operating Expenses: PKR ${telemetry.monthExpensesPkr.toLocaleString()}\n• Net Operating Profit: PKR ${netOperating.toLocaleString()}\n• Stock Pool Profit Potential: PKR ${potentialProfit.toLocaleString()}`
        : `${storeName} — Live Financial & Sales Copilot:\n• Today's Sales: PKR ${telemetry.todaySalesPkr.toLocaleString()} (${telemetry.todayCount} invoices)\n• This Month's Volume: PKR ${telemetry.monthSalesPkr.toLocaleString()} (${telemetry.monthCount} invoices)\n• Month Gross Profit: PKR ${telemetry.monthProfitPkr.toLocaleString()}\n• Operating Expenses: PKR ${telemetry.monthExpensesPkr.toLocaleString()}\n• Est. Net Operating Margin: PKR ${netOperating.toLocaleString()}\n• Inventory Retail Potential: PKR ${potentialProfit.toLocaleString()}`;
    }
  }

  if (q.includes('khata') || q.includes('receivable') || q.includes('payable') || q.includes('supplier') || q.includes('udhar') || q.includes('return')) {
    if (telemetry) {
      return ur
        ? `${storeName} — Khata & Payables Summary:\n• Customer Receivables (Lena): PKR ${telemetry.receivablesPkr.toLocaleString()}\n• Supplier Payables (Dena): PKR ${telemetry.payablesPkr.toLocaleString()}\n• Monthly Returns: PKR ${telemetry.monthReturnsPkr.toLocaleString()}\nTip: High customer receivables ko WhatsApp/SMS reminder se recover karein.`
        : `${storeName} — Khata & Payables Briefing:\n• Customer Receivables: PKR ${telemetry.receivablesPkr.toLocaleString()}\n• Supplier Payables: PKR ${telemetry.payablesPkr.toLocaleString()}\n• Returns This Month: PKR ${telemetry.monthReturnsPkr.toLocaleString()}\nRecommendation: Prioritize collections on overdue Khata accounts to improve working cash flow.`;
    }
  }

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

  if (q.includes('package') || q.includes('plan') || q.includes('price') || q.includes('pricing') || q.includes('counter') || q.includes('kitne') || q.includes('rate')) {
    return answerMartPosSalesAiQuestion(question);
  }

  return ur
    ? `Main MartPOS AI hoon (${storeName}). Aap mujh se pooch sakte hain:\n• "Mujhe poora software chalana sikhao"\n• "Low stock items kaun se hain?"\n• "Aaj ki sales aur profit batao"\n• "POS billing, Khata, Returns, Backup ya Roles kaise use karein?"\n• "MartPOS packages aur pricing batao"`
    : `I am MartPOS AI for ${storeName}. You can ask me in English or Roman Urdu about:\n• "Teach me how to use the whole MartPOS software"\n• "Which items are low in stock or need reordering?"\n• "Today's sales, profit, Khata receivables & expenses"\n• "How to use POS billing, Barcodes, Returns, Cash Shifts, Backup or User Roles"\n• "MartPOS packages, counter limits, and pricing"`;
}

export function answerMartPosSalesAiQuestion(question: string): string {
  const q = question.toLowerCase();
  const ur = isRomanUrduQuery(q);

  if (q.includes('trial') || q.includes('free') || q.includes('demo') || q.includes('muft')) {
    return ur
      ? 'MartPOS 7-Day Free Trial bilkul muft hai (Rs. 0):\n• 1 Counter + Full POS & Inventory access\n• Barcode printing, Khata ledger, aur Financial Reports\n• Web Portal aur Desktop App (.exe) dono par test kar sakte hain\n• Trial khatam hone par aap kisi bhi paid package par upgrade kar sakte hain.'
      : 'The MartPOS 7-Day Free Trial is completely free (PKR 0):\n• Includes 1 Counter with full POS Billing, Inventory Ledger, Customer Khata, Barcode Labels, and Financial Reports\n• Works on both Web Cloud and Windows Desktop (.exe)\n• Seamless upgrade to any paid plan after 7 days.';
  }

  if (q.includes('offline') || q.includes('desktop') || q.includes('sqlite') || q.includes('internet')) {
    return ur
      ? 'Offline Desktop Only Package (Rs. 5,000/month ya Rs. 50,000/year):\n• 100% Offline SQLite database — bina internet ke tez billing\n• 1 Checkout Counter + Direct Thermal Receipt & 50x25mm Barcode Printing\n• .db Backup & Safe Restore support\n• Agar aapko remote cloud dashboard aur multi-counter sync chahiye to Single Counter (Rs. 10,000/mo) ya Growth (Rs. 20,000/mo) best hai.'
      : 'Offline Desktop Only Plan (PKR 5,000/mo or PKR 50,000/yr):\n• 1 Counter running 100% offline on local SQLite — zero internet required\n• Direct 80mm thermal receipt & 50x25mm barcode label printing\n• Instant .db backup & restore\n• Need remote web access or multi-counter sync? Choose Single Counter (PKR 10,000/mo) or Growth 3-Counter (PKR 20,000/mo).';
  }

  if (q.includes('growth') || q.includes('3 counter') || q.includes('three') || q.includes('supermart') || q.includes('6 counter') || q.includes('enterprise') || q.includes('custom')) {
    return ur
      ? 'Multi-Counter MartPOS Packages:\n• Growth (3 Counters): Rs. 20,000/mo (Rs. 220,000/yr) — 3 active counters/staff, Web + Desktop cloud sync, Role-based access (Admin, Manager, Cashier, Finance), AI Inventory Insights.\n• SuperMart (6 Counters): Rs. 35,000/mo (Rs. 400,000/yr) — High-volume supermarkets, 6 concurrent counters, priority support.\n• Enterprise Custom (8+ Counters): Rs. 45,000/mo (Rs. 500,000/yr) — Unlimited/custom counters, multi-branch telemetry & dedicated onboarding.'
      : 'Multi-Counter MartPOS Plans:\n• Growth (3 Counters) — PKR 20,000/mo or PKR 220,000/yr: 3 active counters, Web + Desktop sync, role-based access, and AI Insights.\n• SuperMart (6 Counters) — PKR 35,000/mo or PKR 400,000/yr: Built for busy supermarkets with 6 concurrent counters and priority support.\n• Enterprise Custom (8+ Counters) — PKR 45,000/mo or PKR 500,000/yr: Custom counter capacity, multi-branch telemetry, and dedicated Zenthropic onboarding.';
  }

  if (q.includes('package') || q.includes('plan') || q.includes('price') || q.includes('pricing') || q.includes('cost') || q.includes('rate') || q.includes('counter')) {
    return ur
      ? 'MartPOS Official Packages (Zenthropic Technologies):\n1. 7-Day Free Trial — Rs. 0 (1 Counter)\n2. Offline Desktop Only — Rs. 5,000/mo | Rs. 50,000/yr (1 Counter SQLite)\n3. Single Counter — Rs. 10,000/mo | Rs. 100,000/yr (1 Counter Web + Desktop)\n4. Growth — Rs. 20,000/mo | Rs. 220,000/yr (3 Counters)\n5. SuperMart — Rs. 35,000/mo | Rs. 400,000/yr (6 Counters)\n6. Enterprise Custom — Rs. 45,000/mo | Rs. 500,000/yr (8+ Counters)\n\nYearly billing par up to 2 months free discount milta hai!'
      : 'MartPOS Official Packages & Pricing:\n1. 7-Day Free Trial — PKR 0 (1 Counter)\n2. Offline Desktop Only — PKR 5,000/mo | PKR 50,000/yr (1 Counter, Local SQLite)\n3. Single Counter — PKR 10,000/mo | PKR 100,000/yr (1 Counter, Web + Desktop Cloud)\n4. Growth — PKR 20,000/mo | PKR 220,000/yr (3 Counters, Most Popular)\n5. SuperMart — PKR 35,000/mo | PKR 400,000/yr (6 Counters)\n6. Enterprise Custom — PKR 45,000/mo | PKR 500,000/yr (8+ Counters)\n\nYearly billing saves up to 2 months!';
  }

  if (q.includes('role') || q.includes('staff') || q.includes('login') || q.includes('permission') || q.includes('cashier') || q.includes('manager')) {
    return ur
      ? 'MartPOS me 4 built-in roles hain:\n• Admin: Full store control, settings, license, aur staff management\n• Manager: Inventory, purchases, suppliers, aur operations\n• Cashier: Fast POS billing, returns, aur assigned counter checkout\n• Finance: Cash management, expenses, aur tax/profit reports\nAdmin har staff member ke module permissions aur counter limit Users & Roles se control kar sakta hai.'
      : 'MartPOS includes 4 role-based access levels:\n• Admin: Full system control, licensing, settings, and staff permissions\n• Manager: Inventory, purchases, suppliers, and daily operations\n• Cashier: Fast POS checkout, barcode billing, and customer returns\n• Finance: Cash drawer reconciliation, expenses, and financial reports\nYour active package defines how many counters/staff accounts can operate simultaneously.';
  }

  if (q.includes('feature') || q.includes('barcode') || q.includes('khata') || q.includes('report') || q.includes('kya')) {
    return ur
      ? 'MartPOS Enterprise Features:\n• Sub-millisecond Barcode POS (hold bills, split payments, discounts)\n• 50x25mm Thermal Barcode Sticker Printing & Queue\n• Double-entry Inventory & Supplier Purchase Orders\n• Customer Khata (Udhar) & Recovery Ledger\n• 7 Detailed Financial Reports + AI Stock Insights\n• Offline SQLite Desktop (.exe) + Cloud Web Portal sync'
      : 'Key MartPOS Enterprise Features:\n• High-speed Barcode POS with held bills, split tenders & returns\n• 50x25mm Thermal Barcode Label Generator & Print Queue\n• Traceable Inventory Ledger, Supplier POs & Low-Stock Alerts\n• Customer Credit (Khata) & Supplier Payables Tracking\n• 7 Financial & Tax Reports + AI Reorder Forecasting\n• Available on both Windows Desktop (.exe) and Cloud Web Portal';
  }

  if (q.includes('suite') || q.includes('schooliq') || q.includes('hredge') || q.includes('warehouse') || q.includes('ledgerx') || q.includes('dineos') || q.includes('zenthropic') || q.includes('product')) {
    return ur
      ? 'Zenthropic Technologies Software Suite (6 Products):\n• MartPOS (LIVE): Multi-Counter Retail POS & Cloud Inventory\n• SchoolIQ: School/College ERP, Fee Challans & Attendance\n• HREdge: Biometric HR, Payroll & Tax Slips\n• WarehouseOS: Multi-Hub Logistics & Bin Tracking\n• LedgerX: Double-Entry Accounting & Tax Compliance\n• DineOS: Restaurant Kitchen Display & Table POS\nSab products Hyderabad, Sindh se engineered hain!'
      : 'Zenthropic Enterprise Software Suite (6 Products):\n1. MartPOS (LIVE NOW) — Multi-Counter Retail POS & Cloud Inventory\n2. SchoolIQ — School & College ERP, Fee Challans & Exams\n3. HREdge — HR, Biometric Attendance & Automated Payroll\n4. WarehouseOS — Logistics WMS & Multi-Hub Stock Transfers\n5. LedgerX — Financial Accounting & Tax Ledger\n6. DineOS — Restaurant POS & Kitchen Display System';
  }

  if (q.includes('security') || q.includes('igrc') || q.includes('safe') || q.includes('backup') || q.includes('sync')) {
    return ur
      ? 'MartPOS Enterprise Security & Cloud Sync:\n• PBKDF2-SHA256 Salted Staff Passwords + Rate-Limited Login\n• HMAC-SHA256 Cryptographically Signed License Keys\n• Single-Device Session Lock (ek user ek waqt me ek hi jagah login)\n• Live Cloud Snapshot Sync + .db SQLite Offline Backup/Restore'
      : 'MartPOS Enterprise Security Architecture:\n• PBKDF2-SHA256 Salted Staff Password Hashing + Login Brute-Force Lockout\n• HMAC-SHA256 Cryptographically Signed License Keys\n• Real-Time Single-Session Lock & Instant Subuser Permission Revocation\n• Integer Minor-Unit Financial Math (Zero Floating-Point Drift) + .db Backups';
  }

  return ur
    ? 'Assalam-o-Alaikum! Main Zenthropic MartPOS AI Assistant hoon. Aap mujh se pooch sakte hain:\n• "Sab packages aur PKR prices batao"\n• "3 counters ke liye kaun sa plan best hai?"\n• "Offline Desktop vs Cloud Web me kya farq hai?"\n• "Zenthropic ke saare 6 products batao"\n• "Security, roles aur barcode printing kaise kaam karte hain?"'
    : 'Hello! I am the Zenthropic MartPOS AI Copilot. Ask me anything about:\n• All 6 MartPOS packages, counter limits & PKR pricing\n• Comparing Single Counter, Growth (3-Counter), SuperMart (6-Counter) & Enterprise\n• Offline Desktop (.exe) vs Cloud Web Portal\n• Zenthropic Suite (MartPOS, SchoolIQ, HREdge, WarehouseOS, LedgerX, DineOS)\n• Security, roles, barcode printing, and Khata ledger';
}

export async function askMartPosCopilotAsync(
  question: string,
  report: AiInventoryReport,
  storeName: string,
  telemetry?: AiStoreTelemetry,
  geminiApiKey?: string,
): Promise<string> {
  const localReply = answerMartPosAiQuestion(question, report, storeName, telemetry);
  const contextSummary = {
    storeName,
    activeSkus: report.totalActiveSkus,
    lowStockCount: report.lowStockCount,
    inventoryCostPkr: report.totalInventoryCostPkr,
    inventoryRetailPkr: report.totalRetailValuePkr,
    topReorders: report.reorderSuggestions.slice(0, 5),
    topSlowMovers: report.slowMovers.slice(0, 5),
    telemetry,
  };

  // 1. Try server-side free Gemini proxy (/api/ai-copilot) so API key stays protected on server
  try {
    const isWebHttp = typeof window !== 'undefined' && window.location.protocol.startsWith('http');
    const endpoint = isWebHttp
      ? '/api/ai-copilot'
      : 'https://zenthropic-martpos-web.vercel.app/api/ai-copilot';
    const proxyRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, storeName, mode: 'store', context: contextSummary }),
    });
    if (proxyRes.ok) {
      const pJson = (await proxyRes.json()) as { reply?: string; fallback?: boolean };
      if (pJson.reply && !pJson.fallback) return pJson.reply;
    }
  } catch {
    // Offline or proxy unreachable -> fall through to direct key or local ML engine
  }

  if (!geminiApiKey) return localReply;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `You are MartPOS Enterprise AI Business Copilot for "${storeName}" (powered by Zenthropic Technologies, Pakistan). Answer concisely in the user's language (English or Roman Urdu) using ONLY these live store metrics (PKR):\n${JSON.stringify(contextSummary)}\n\nUser Question: ${question}`,
                },
              ],
            },
          ],
        }),
      },
    );
    if (!res.ok) return localReply;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return text || localReply;
  } catch {
    return localReply;
  }
}
