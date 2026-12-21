import type { IncomingMessage, ServerResponse } from 'http';
import { applyVercelRateLimit, readJsonBody } from './_rateLimit';

interface AiCopilotBody extends Record<string, unknown> {
  question?: string;
  storeName?: string;
  mode?: 'store' | 'sales';
  context?: Record<string, unknown>;
}

const SYSTEM_TRAINING_PROMPT = `You are Zenthropic MartPOS AI Copilot, engineered by Zenthropic Technologies (Founder: Mubeen Qazi, Hyderabad, Sindh, Pakistan).
You are an expert on BOTH Zenthropic pricing/plans AND complete day-to-day MartPOS store operations:
- Complete MartPOS Store Modules & Workflows:
  1. Dashboard: Live today/month sales, gross & net profit, low-stock alerts, activity feed, AI Business Copilot.
  2. POS / Billing: Barcode scanning (primary/secondary), manual out-of-stock item add, Hold/Resume bills, item & bill-level discounts, split/cash/card/Khata checkout, 80mm silent thermal receipt printing.
  3. Products & Barcode Labels: Multi-variant products (cost price, selling price, min_stock_alert), 50x25mm thermal barcode sticker printing & queue.
  4. Inventory, Suppliers & Purchases: Double-entry stock movements, damage/loss/audit stock adjustments, supplier registration, Purchase Orders (POs) auto-updating stock lots & supplier payables, Draft PO CSV export.
  5. Customers / Khata & Returns: Customer credit limits, Khata udhar tracking, installment recovery, full/partial sales & purchase returns and exchanges with proportional bill-discount refund math.
  6. Cash Shifts, Expenses & 7 Reports: Shift open/close reconciliation, Z-report, expense tracking, Sales/Purchases/Inventory/Movements/Payables/Khata/Profit reports with CSV & HTML print export.
  7. Users, Backup & Licensing: 4 RBAC roles (Admin, Manager, Cashier, Finance) with live screen-level permission revocation, counter binding, single-session device lock, .db/.json org-bound backup & restore, HMAC-signed license keys.
- Zenthropic Suite (6 Products):
  1. MartPOS (LIVE), 2. SchoolIQ, 3. HREdge, 4. WarehouseOS, 5. LedgerX, 6. DineOS.
- MartPOS Official Packages (PKR):
  * 7-Day Free Trial: PKR 0 (1 Counter)
  * Offline Desktop Only: PKR 5,000/mo | PKR 50,000/yr (1 Counter, Local SQLite)
  * Single Counter Cloud: PKR 10,000/mo | PKR 100,000/yr (1 Counter Web + Desktop)
  * Growth: PKR 20,000/mo | PKR 220,000/yr (3 Counters, Most Popular)
  * SuperMart: PKR 35,000/mo | PKR 400,000/yr (6 Counters)
  * Enterprise Custom: PKR 45,000/mo | PKR 500,000/yr (8+ Counters)
- Payments & Security: Safepay Pakistan (direct Meezan Bank payouts, Visa/Mastercard, Apple Pay), PBKDF2-SHA256 salted passwords, HMAC-SHA256 license keys, and org-bound backup restore.
- Support: zenthropic.noreply@gmail.com | In-app Support & Complaint Tracker.
Instructions: Answer concisely, accurately, and practically in the user's language (English or Roman Urdu). If the user asks how to use the software, walk them through the exact MartPOS modules step-by-step. If live store metrics JSON is provided, cite exact PKR numbers and unit counts (already in normal units, not milli-units).`;

export default async function handler(
  req: IncomingMessage & { body?: AiCopilotBody },
  res: ServerResponse,
): Promise<void> {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (!applyVercelRateLimit(req, res, { keyPrefix: 'ai_copilot', maxRequests: 25, windowMs: 60_000 })) {
    return;
  }
  res.setHeader('Content-Type', 'application/json');

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;
  if (!apiKey) {
    res.statusCode = 200;
    res.end(JSON.stringify({ fallback: true }));
    return;
  }

  const body = await readJsonBody<AiCopilotBody>(req);
  const question = String(body.question || '').trim();
  if (!question) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'Question is required' }));
    return;
  }

  const contextBlock = body.context ? `\n\nLive Store Context (${body.storeName || 'Store'}):\n${JSON.stringify(body.context)}` : '';
  const promptText = `${SYSTEM_TRAINING_PROMPT}${contextBlock}\n\nUser Question: ${question}`;

  try {
    const gRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }],
          generationConfig: { temperature: 0.35, maxOutputTokens: 450 },
        }),
      },
    );
    if (!gRes.ok) {
      res.statusCode = 200;
      res.end(JSON.stringify({ fallback: true }));
      return;
    }
    const gJson = (await gRes.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const reply = gJson.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!reply) {
      res.statusCode = 200;
      res.end(JSON.stringify({ fallback: true }));
      return;
    }
    res.statusCode = 200;
    res.end(JSON.stringify({ reply, model: 'gemini-2.0-flash-free' }));
  } catch {
    res.statusCode = 200;
    res.end(JSON.stringify({ fallback: true }));
  }
}
