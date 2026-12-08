import { useEffect, useState } from 'react';
import { X, Sparkles, Send, AlertTriangle, Package } from 'lucide-react';
import {
  analyzeStoreInventoryML,
  answerMartPosAiQuestion,
  type AiInventoryReport,
} from '@shared/utils/martposAi';
import { useAuthStore } from '@/stores/authStore';

interface AiInsightsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AiInsightsModal({ isOpen, onClose }: AiInsightsModalProps): React.JSX.Element | null {
  const { currentUser } = useAuthStore();
  const [report, setReport] = useState<AiInventoryReport | null>(null);
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<Array<{ who: 'bot' | 'user'; text: string }>>([
    {
      who: 'bot',
      text: 'Hello! I am MartPOS AI. Select a quick question below or ask me about low-stock reorder forecasts, slow-moving inventory, or store valuation.',
    },
  ]);

  useEffect(() => {
    if (!isOpen || !window.martpos) return;
    void window.martpos.products.list({ is_active: true }).then((res) => {
      if (res.success) {
        const mapped = res.data.flatMap((p) => {
          if (p.variants && p.variants.length > 0) {
            return p.variants.map((v) => ({
              id: v.id,
              name: `${p.name} (${v.variant_name})`,
              stock_quantity: Number(v.available_stock ?? 0),
              reorder_level: Number(v.min_stock_alert ?? 10),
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
    });
  }, [isOpen]);

  if (!isOpen) return null;

  const storeName = currentUser?.storeName || 'Your Store';

  const handleAsk = (e: React.FormEvent): void => {
    e.preventDefault();
    const q = question.trim();
    if (!q || !report) return;
    const reply = answerMartPosAiQuestion(q, report, storeName);
    setMessages((prev) => [...prev, { who: 'user', text: q }, { who: 'bot', text: reply }]);
    setQuestion('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 text-slate-900 dark:text-slate-100 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/15 text-amber-600">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black">MartPOS AI & ML Insights</h2>
              <p className="text-xs text-slate-500">Smart Reorder Forecast, Slow Movers & Store Q/A</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>

        {report && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 text-xs">
            <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10">
              <div className="font-bold flex items-center gap-1.5 text-amber-700 dark:text-amber-300 mb-1">
                <AlertTriangle className="w-3.5 h-3.5" /> Reorder Alerts ({report.lowStockCount})
              </div>
              {report.reorderSuggestions.length === 0 ? (
                <p className="text-slate-500">All SKUs are well stocked.</p>
              ) : (
                <ul className="space-y-1">
                  {report.reorderSuggestions.slice(0, 3).map((r) => (
                    <li key={r.name} className="flex justify-between">
                      <span className="truncate pr-2">{r.name}</span>
                      <span className="font-mono font-bold">+{r.suggestedOrderQty}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
              <div className="font-bold flex items-center gap-1.5 mb-1">
                <Package className="w-3.5 h-3.5 text-emerald-500" /> Inventory Valuation
              </div>
              <p>Active SKUs: <strong>{report.totalActiveSkus}</strong></p>
              <p>Cost Pool: <strong>PKR {report.totalInventoryCostPkr.toLocaleString()}</strong></p>
              <p>Retail Value: <strong>PKR {report.totalRetailValuePkr.toLocaleString()}</strong></p>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto space-y-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 mb-3 text-xs min-h-[180px]">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`p-2.5 rounded-xl whitespace-pre-line max-w-[85%] ${
                m.who === 'user'
                  ? 'ml-auto bg-amber-500 text-slate-950 font-semibold'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800'
              }`}
            >
              {m.text}
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5 mb-3">
          {[
            'Which items are low in stock?',
            'Show slow-moving stock',
            'Give me an inventory & profit summary',
          ].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                if (!report) return;
                setMessages((prev) => [
                  ...prev,
                  { who: 'user', text: preset },
                  { who: 'bot', text: answerMartPosAiQuestion(preset, report, storeName) },
                ]);
              }}
              className="px-2.5 py-1 rounded-full border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold hover:border-amber-500"
            >
              {preset}
            </button>
          ))}
        </div>

        <form onSubmit={handleAsk} className="flex gap-2">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask in English or Roman Urdu (e.g. 'Which items need reordering?')"
            className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs inline-flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" /> Ask AI
          </button>
        </form>
      </div>
    </div>
  );
}
