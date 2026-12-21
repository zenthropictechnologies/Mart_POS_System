import { useEffect, useState } from 'react';
import { X, Sparkles, Send, AlertTriangle, Package, TrendingUp, Wallet, Download, ShoppingBag } from 'lucide-react';
import {
  analyzeStoreInventoryML,
  askMartPosCopilotAsync,
  type AiInventoryReport,
  type AiStoreTelemetry,
} from '@shared/utils/martposAi';
import { useAuthStore } from '@/stores/authStore';
import { showToast } from '@/components/ui/Toast';

interface AiInsightsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AiInsightsModal({ isOpen, onClose }: AiInsightsModalProps): React.JSX.Element | null {
  const { currentUser } = useAuthStore();
  const [report, setReport] = useState<AiInventoryReport | null>(null);
  const [telemetry, setTelemetry] = useState<AiStoreTelemetry | undefined>(undefined);
  const [question, setQuestion] = useState('');
  const [thinking, setThinking] = useState(false);
  const [messages, setMessages] = useState<Array<{ who: 'bot' | 'user'; text: string }>>([
    {
      who: 'bot',
      text: 'Hello! I am the upgraded MartPOS AI Business Copilot. I now have live access to your Sales, Profit, Expenses, Customer Khata, Supplier Payables, and Inventory. Ask me anything in English or Roman Urdu!',
    },
  ]);

  useEffect(() => {
    if (!isOpen || !window.martpos) return;
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const monthStartStr = `${now.toISOString().slice(0, 7)}-01`;
    void Promise.all([
      window.martpos.products.list({ is_active: true }),
      window.martpos.reports.getSales({ date_from: todayStr, date_to: todayStr }),
      window.martpos.reports.getSales({ date_from: monthStartStr, date_to: todayStr }),
      window.martpos.reports.getProfitSummary({ date_from: monthStartStr, date_to: todayStr }),
      window.martpos.reports.getCustomers({}),
      window.martpos.reports.getSuppliers({}),
      window.martpos.expenses.getSummary({ date_from: monthStartStr, date_to: todayStr }),
    ]).then(([prodRes, todaySalesRes, monthSalesRes, profitRes, custRes, suppRes, expRes]) => {
      if (prodRes.success) {
        const mapped = prodRes.data.flatMap((p) => {
          if (p.variants && p.variants.length > 0) {
            return p.variants.map((v) => ({
              id: v.id,
              name: `${p.name} (${v.variant_name})`,
              stock_quantity: Number((Number(v.available_stock ?? 0) / 1000).toFixed(3)),
              reorder_level: Number((Number(v.min_stock_alert ?? 10000) / 1000).toFixed(3)),
              cost_price_minor: Number(v.purchase_price_minor ?? 0),
              selling_price_minor: Number(v.selling_price_minor ?? 0),
              is_active: v.is_active,
            }));
          }
          return [
            {
              id: p.id,
              name: p.name,
              stock_quantity: 0,
              reorder_level: 10,
              cost_price_minor: 0,
              selling_price_minor: 0,
              is_active: p.is_active,
            },
          ];
        });
        setReport(analyzeStoreInventoryML(mapped));
      }
      const todayData = todaySalesRes.success ? todaySalesRes.data : null;
      const monthData = monthSalesRes.success ? monthSalesRes.data : null;
      const profitData = profitRes.success ? profitRes.data : null;
      const custData = custRes.success ? custRes.data : null;
      const suppData = suppRes.success ? suppRes.data : null;
      const expData = expRes.success ? expRes.data : null;
      setTelemetry({
        todaySalesPkr: Math.round(Number(todayData?.summary?.net_sales_minor ?? 0) / 100),
        todayCount: Number(todayData?.summary?.total_sales_count ?? 0),
        monthSalesPkr: Math.round(Number(monthData?.summary?.net_sales_minor ?? profitData?.total_revenue_minor ?? 0) / 100),
        monthCount: Number(monthData?.summary?.total_sales_count ?? 0),
        monthProfitPkr: Math.round(Number(profitData?.total_gross_profit_minor ?? 0) / 100),
        monthExpensesPkr: Math.round(Number(expData?.total_expenses_minor ?? 0) / 100),
        receivablesPkr: Math.round(Number(custData?.summary?.total_receivable_balance_minor ?? 0) / 100),
        payablesPkr: Math.round(Number(suppData?.summary?.total_payable_balance_minor ?? 0) / 100),
        monthReturnsPkr: Math.round(Number(monthData?.summary?.returns_refunded_minor ?? 0) / 100),
      });
    });
  }, [isOpen]);

  if (!isOpen) return null;

  const storeName = currentUser?.storeName || 'Your Store';
  const geminiKey = (import.meta.env.VITE_GEMINI_API_KEY as string | undefined) || undefined;

  const sendPrompt = async (promptText: string): Promise<void> => {
    const q = promptText.trim();
    if (!q || !report || thinking) return;
    setMessages((prev) => [...prev, { who: 'user', text: q }]);
    setThinking(true);
    const reply = await askMartPosCopilotAsync(q, report, storeName, telemetry, geminiKey);
    setMessages((prev) => [...prev, { who: 'bot', text: reply }]);
    setThinking(false);
  };

  const handleAsk = (e: React.FormEvent): void => {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;
    setQuestion('');
    void sendPrompt(q);
  };

  const exportBriefing = (): void => {
    if (!report) return;
    const lines = [
      `MartPOS AI Business Briefing — ${storeName}`,
      `Generated: ${new Date().toLocaleString()}`,
      `Active SKUs: ${report.totalActiveSkus} | Low Stock: ${report.lowStockCount}`,
      `Inventory Cost: PKR ${report.totalInventoryCostPkr.toLocaleString()} | Retail: PKR ${report.totalRetailValuePkr.toLocaleString()}`,
      telemetry
        ? `Today Sales: PKR ${telemetry.todaySalesPkr.toLocaleString()} | Month Sales: PKR ${telemetry.monthSalesPkr.toLocaleString()} | Month Profit: PKR ${telemetry.monthProfitPkr.toLocaleString()}`
        : '',
      '',
      '--- REORDER SUGGESTIONS ---',
      ...report.reorderSuggestions.map(
        (r) => `- ${r.name}: Stock ${r.currentStock} / Min ${r.reorderLevel} -> Order +${r.suggestedOrderQty} (Est Margin ${r.estimatedMarginPct}%)`,
      ),
      '',
      '--- SLOW MOVERS ---',
      ...report.slowMovers.map(
        (s) => `- ${s.name}: ${s.stockQuantity} units (PKR ${s.tiedCapitalPkr.toLocaleString()} tied up)`,
      ),
    ];
    const blob = new Blob([lines.filter(Boolean).join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `martpos_ai_briefing_${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadReorderPo = (): void => {
    if (!report || report.reorderSuggestions.length === 0) return;
    const csvRows = [
      ['Product / Variant', 'Current Stock', 'Reorder Level', 'Suggested Order Qty', 'Est Margin %'],
      ...report.reorderSuggestions.map((r) => [
        `"${r.name.replace(/"/g, '""')}"`,
        String(r.currentStock),
        String(r.reorderLevel),
        String(r.suggestedOrderQty),
        `${r.estimatedMarginPct}%`,
      ]),
    ];
    const blob = new Blob([csvRows.map((row) => row.join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `martpos_ai_reorder_po_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('success', `Generated Reorder PO sheet for ${report.reorderSuggestions.length} low-stock SKU(s).`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-4xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 text-slate-900 dark:text-slate-100 max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-600">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-black">MartPOS AI Business Copilot</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Live Sales, Profit, Khata Receivables, Reorder Forecast &amp; Slow Movers
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {report && (
              <button
                type="button"
                onClick={exportBriefing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" /> Export Briefing
              </button>
            )}
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {report && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4 text-xs">
            <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10">
              <div className="font-bold flex items-center gap-1.5 text-amber-700 dark:text-amber-300 mb-1">
                <AlertTriangle className="w-3.5 h-3.5" /> Reorder Alerts ({report.lowStockCount})
              </div>
              {report.reorderSuggestions.length === 0 ? (
                <p className="text-slate-600 dark:text-slate-400">All SKUs are well stocked.</p>
              ) : (
                <div className="space-y-1.5">
                  <ul className="space-y-1">
                    {report.reorderSuggestions.slice(0, 2).map((r) => (
                      <li key={r.name} className="flex justify-between">
                        <span className="truncate pr-2">{r.name}</span>
                        <span className="font-mono font-bold">+{r.suggestedOrderQty}</span>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={handleDownloadReorderPo}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 dark:text-amber-300 hover:underline"
                  >
                    <ShoppingBag className="w-3 h-3" /> Export Draft PO (.csv)
                  </button>
                </div>
              )}
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
              <div className="font-bold flex items-center gap-1.5 mb-1">
                <Package className="w-3.5 h-3.5 text-emerald-500" /> Inventory Value
              </div>
              <p>Active SKUs: <strong>{report.totalActiveSkus}</strong></p>
              <p>Retail: <strong>PKR {report.totalRetailValuePkr.toLocaleString()}</strong></p>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
              <div className="font-bold flex items-center gap-1.5 mb-1">
                <TrendingUp className="w-3.5 h-3.5 text-cyan-500" /> Live Sales &amp; Profit
              </div>
              <p>Today: <strong>PKR {(telemetry?.todaySalesPkr ?? 0).toLocaleString()}</strong></p>
              <p>Month Profit: <strong>PKR {(telemetry?.monthProfitPkr ?? 0).toLocaleString()}</strong></p>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
              <div className="font-bold flex items-center gap-1.5 mb-1">
                <Wallet className="w-3.5 h-3.5 text-violet-500" /> Khata &amp; Payables
              </div>
              <p>Receivables: <strong>PKR {(telemetry?.receivablesPkr ?? 0).toLocaleString()}</strong></p>
              <p>Payables: <strong>PKR {(telemetry?.payablesPkr ?? 0).toLocaleString()}</strong></p>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto space-y-2.5 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 mb-3 text-xs min-h-[220px]">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`p-3 rounded-xl whitespace-pre-line max-w-[85%] leading-relaxed ${
                m.who === 'user'
                  ? 'ml-auto bg-amber-500 text-slate-950 font-semibold'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800'
              }`}
            >
              {m.text}
            </div>
          ))}
          {thinking && (
            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-fit text-slate-500">
              Analyzing store metrics...
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5 mb-3">
          {[
            "Today's sales & profit summary",
            'Which items are low in stock?',
            'Customer Khata & supplier payables',
            'Show slow-moving stock',
            'Give me an inventory valuation',
          ].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => void sendPrompt(preset)}
              className="px-3 py-1.5 rounded-full border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold hover:border-amber-500"
            >
              {preset}
            </button>
          ))}
        </div>

        <form onSubmit={handleAsk} className="flex gap-2">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask in English or Roman Urdu (e.g. 'Aaj ki sales aur profit batao')"
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          />
          <button
            type="submit"
            disabled={thinking}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" /> Ask AI
          </button>
        </form>
      </div>
    </div>
  );
}
