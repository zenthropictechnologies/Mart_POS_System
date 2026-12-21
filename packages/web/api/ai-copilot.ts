import type { IncomingMessage, ServerResponse } from 'http';

interface AiCopilotBody {
  question?: string;
  storeName?: string;
  mode?: 'store' | 'sales';
  context?: Record<string, unknown>;
}

const SYSTEM_TRAINING_PROMPT = `You are Zenthropic MartPOS AI Copilot, engineered by Zenthropic Technologies (Founder: Mubeen Qazi, Hyderabad, Sindh, Pakistan).
Key Knowledge Base:
- Products (6):
  1. MartPOS (LIVE): Multi-Counter Retail POS & Cloud Inventory (Windows Desktop .exe + Web SaaS). Features: 0% float drift integer minor-unit math, barcode POS & 50x25mm sticker print queue, double-entry inventory, supplier POs, customer Khata (udhar), expenses, cash shifts, 7 financial reports, .db SQLite backup & org-bound restore, 4 RBAC roles (Admin, Manager, Cashier, Finance) with live permission revocation & single-session lock.
  2. SchoolIQ (Coming Soon): School/College ERP, Fee Challans & Attendance.
  3. HREdge (Coming Soon): Biometric HR, Payroll & Tax Slips.
  4. WarehouseOS (Coming Soon): Multi-Hub Logistics & Batch WMS.
  5. LedgerX (Coming Soon): Double-Entry Accounting & Tax.
  6. DineOS (Coming Soon): Restaurant POS & Kitchen Display.
- MartPOS Official Packages (PKR):
  * 7-Day Free Trial: PKR 0 (1 Counter)
  * Offline Desktop Only: PKR 5,000/mo | PKR 50,000/yr (1 Counter, Local SQLite, zero internet needed)
  * Single Counter Cloud: PKR 10,000/mo | PKR 100,000/yr (1 Counter Web + Desktop)
  * Growth: PKR 20,000/mo | PKR 220,000/yr (3 Counters, Most Popular)
  * SuperMart: PKR 35,000/mo | PKR 400,000/yr (6 Counters)
  * Enterprise Custom: PKR 45,000/mo | PKR 500,000/yr (8+ Counters)
- Payments & Security: Safepay Pakistan (direct Meezan Bank payouts, Visa/Mastercard, Apple Pay), PBKDF2-SHA256 salted passwords, HMAC-SHA256 license keys, and org-bound backup restore.
- Support: zenthropic.noreply@gmail.com | In-app Support & Complaint Tracker.
Instructions: Answer concisely, accurately, and practically in the user's language (English or Roman Urdu). If live store metrics JSON is provided, cite exact PKR numbers and actionable recommendations.`;

export default async function handler(
  req: IncomingMessage & { body?: AiCopilotBody },
  res: ServerResponse,
): Promise<void> {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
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

  const body = req.body || {};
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
