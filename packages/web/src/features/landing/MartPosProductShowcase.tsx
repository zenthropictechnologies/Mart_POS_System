import React, { useState } from 'react';
import {
  Crown,
  ShoppingCart,
  Boxes,
  BarChart3,
  Monitor,
  ShieldCheck,
  Download,
  ArrowRight,
  Database,
  Sparkles,
  Zap,
  Sun,
  Moon,
  CheckCircle2,
  Bot,
  Send,
  X,
  MessageSquare,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { DownloadDesktopModal } from '@/components/ui/DownloadDesktopModal';
import { answerMartPosSalesAiQuestion } from '@shared/utils/martposAi';

interface MartPosProductShowcaseProps {
  onProceedToLogin: () => void;
}

interface PackagePlanCard {
  id: string;
  name: string;
  badge?: string;
  counters: string;
  monthlyPkr: number;
  yearlyPkr: number;
  description: string;
  features: string[];
  highlighted?: boolean;
}

const MARTPOS_PACKAGES: PackagePlanCard[] = [
  {
    id: 'free_trial',
    name: '7-Day Free Trial',
    badge: 'Try Free',
    counters: '1 Counter Included',
    monthlyPkr: 0,
    yearlyPkr: 0,
    description: 'Full-featured evaluation for single-counter marts on Web Cloud & Windows Desktop.',
    features: [
      '1 Active POS Counter & Admin Access',
      'Barcode Billing, Returns & Held Bills',
      'Inventory Ledger & 50x25mm Label Printing',
      'Customer Khata & Financial Reports',
    ],
  },
  {
    id: 'offline_single',
    name: 'Offline Desktop Only',
    counters: '1 Counter (Local SQLite)',
    monthlyPkr: 5000,
    yearlyPkr: 50000,
    description: '100% offline Windows Desktop app with zero internet dependency and local backups.',
    features: [
      '1 Dedicated Checkout Counter (.exe)',
      'Local SQLite Engine — Zero Internet Needed',
      'Direct 80mm Thermal & Barcode Printers',
      'Instant .db Backup & Safe Restore',
    ],
  },
  {
    id: 'single',
    name: 'Single Counter',
    counters: '1 Counter (Web + Desktop)',
    monthlyPkr: 10000,
    yearlyPkr: 100000,
    description: 'Ideal for growing retail shops needing both counter speed and remote cloud access.',
    features: [
      '1 Active Counter + Remote Web Dashboard',
      'Real-time Cloud Sync & Audit Trail',
      'Supplier Purchases, Payables & Khata',
      'AI Stock Reorder & Margin Insights',
    ],
  },
  {
    id: 'three_counters',
    name: 'Growth',
    badge: 'Most Popular',
    counters: '3 Counters Included',
    monthlyPkr: 20000,
    yearlyPkr: 220000,
    highlighted: true,
    description: 'Built for busy mini-marts and departmental stores running multiple checkout lanes.',
    features: [
      'Up to 3 Concurrent Counters & Staff Logins',
      'Role-Based Access (Admin, Manager, Cashier, Finance)',
      'Per-Counter Assignment & Module Permissions',
      'Cross-Platform Desktop + Cloud Web Sync',
    ],
  },
  {
    id: 'six_counters',
    name: 'SuperMart',
    counters: '6 Counters Included',
    monthlyPkr: 35000,
    yearlyPkr: 400000,
    description: 'High-volume supermarket package with multi-lane concurrency and priority support.',
    features: [
      'Up to 6 Concurrent Counters & Operators',
      'Full 7 Financial, Tax & Z-Report Suite',
      'Batch Barcode Queue & Bulk Stock Control',
      'Priority Zenthropic Support & Onboarding',
    ],
  },
  {
    id: 'custom',
    name: 'Enterprise Custom',
    badge: 'Unlimited Scale',
    counters: '8+ Counters (Custom)',
    monthlyPkr: 45000,
    yearlyPkr: 500000,
    description: 'Tailored multi-branch retail architecture for large chains and wholesale marts.',
    features: [
      '8+ Concurrent Counters (Scalable Quota)',
      'Multi-Branch Telemetry & Executive Audit',
      'Dedicated Account Manager & Custom SLA',
      'White-Glove Data Migration & Training',
    ],
  },
];

export function MartPosProductShowcase({ onProceedToLogin }: MartPosProductShowcaseProps): React.JSX.Element {
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [isAiOpen, setIsAiOpen] = useState(false);
  const [aiInput, setAiInput] = useState('');
  const [aiMessages, setAiMessages] = useState<Array<{ sender: 'bot' | 'user'; text: string }>>([
    {
      sender: 'bot',
      text: 'Hello! I am the MartPOS AI Assistant. Ask me about our packages, counter limits, PKR pricing, Offline Desktop vs Web Cloud, or store features!',
    },
  ]);
  const isLight = theme === 'light';

  const handleAiSend = (customPrompt?: string) => {
    const q = (customPrompt ?? aiInput).trim();
    if (!q) return;
    setAiMessages((prev) => [...prev, { sender: 'user', text: q }]);
    if (!customPrompt) setAiInput('');
    void fetch('/api/ai-copilot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: q, mode: 'sales', storeName: 'MartPOS Showcase' }),
    })
      .then((r) => r.json())
      .then((data: { reply?: string; fallback?: boolean }) => {
        const reply = data.reply && !data.fallback ? data.reply : answerMartPosSalesAiQuestion(q);
        setAiMessages((prev) => [...prev, { sender: 'bot', text: reply }]);
      })
      .catch(() => {
        setAiMessages((prev) => [...prev, { sender: 'bot', text: answerMartPosSalesAiQuestion(q) }]);
      });
  };

  return (
    <div className={`h-screen overflow-y-auto flex flex-col antialiased selection:bg-amber-500 selection:text-slate-950 relative overflow-x-hidden transition-colors ${isLight ? 'bg-slate-50 text-slate-900' : 'bg-slate-950 text-slate-100'}`}>
      {/* Background Glows */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 left-1/3 w-[600px] h-[600px] bg-amber-500/10 rounded-full blur-[130px]" />
        <div className="absolute bottom-10 right-1/4 w-[500px] h-[500px] bg-cyan-500/10 rounded-full blur-[130px]" />
      </div>

      {/* Navigation Header */}
      <header className={`border-b backdrop-blur-md sticky top-0 z-40 ${isLight ? 'border-slate-200 bg-white/85' : 'border-slate-800/80 bg-slate-950/70'}`}>
        <div className="max-w-7xl mx-auto px-6 h-18 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 shadow-lg shadow-amber-500/20">
              <Crown className="h-6 w-6 fill-slate-950 stroke-[1.75]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className={`font-black text-lg tracking-tight uppercase ${isLight ? 'text-slate-900' : 'text-white'}`}>MartPOS</span>
                <span className="text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                  Enterprise
                </span>
              </div>
              <p className={`text-[11px] font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Powered by Zenthropic Technologies</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <a
              href="#packages-section"
              className={`hidden md:inline-flex px-3 py-1.5 rounded-xl text-xs font-bold transition ${isLight ? 'text-slate-700 hover:bg-slate-100' : 'text-slate-200 hover:bg-slate-800'}`}
            >
              Plans &amp; Packages
            </a>
            <button
              type="button"
              onClick={() => setIsAiOpen(true)}
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition ${isLight ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100' : 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'}`}
            >
              <Bot className="h-3.5 w-3.5" />
              <span>Ask AI</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme(isLight ? 'dark' : 'light')}
              className={`p-2 rounded-xl border text-xs font-semibold transition ${isLight ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100' : 'border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800'}`}
              title="Toggle Light/Dark Theme"
            >
              {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-amber-400" />}
            </button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowDownloadModal(true)}
              leftIcon={<Download className="h-4 w-4 text-amber-500" />}
              className={`text-xs hidden sm:inline-flex ${isLight ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100' : 'bg-slate-900 border-slate-800 hover:bg-slate-800'}`}
            >
              Download Desktop (.exe)
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={onProceedToLogin}
              rightIcon={<ArrowRight className="h-4 w-4" />}
              className="bg-gradient-to-r from-amber-400 to-amber-600 text-slate-950 font-bold border-0 shadow-lg shadow-amber-500/20"
            >
              Sign In to Web Portal
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1 max-w-7xl mx-auto px-6 py-12 relative z-10 w-full space-y-16">
        <div className="text-center max-w-3xl mx-auto space-y-6 pt-6">
          <div className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-semibold shadow-sm ${isLight ? 'bg-white border-slate-200 text-slate-700' : 'bg-slate-900 border-slate-800 text-slate-300'}`}>
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
            <span className="text-amber-600 dark:text-amber-400">MartPOS Product Showcase</span>
            <span className="text-slate-400">•</span>
            <span>Enterprise Retail Operating System</span>
          </div>

          <h1 className={`text-4xl sm:text-6xl font-black tracking-tight leading-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
            The Complete Retail POS & <br />
            <span className="bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600 bg-clip-text text-transparent">
              Cloud Inventory Engine
            </span>
          </h1>

          <p className={`text-base sm:text-lg leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
            Built for modern supermarkets, department stores, and retail marts. Zero floating-point math, 100% deterministic ledger accounting, sub-millisecond barcode checkout, and multi-branch cloud telemetry.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
            <Button
              variant="primary"
              size="lg"
              onClick={onProceedToLogin}
              rightIcon={<ArrowRight className="h-5 w-5" />}
              className="w-full sm:w-auto bg-gradient-to-r from-amber-400 to-amber-600 text-slate-950 font-black text-base px-8 shadow-xl shadow-amber-500/20 hover:scale-[1.02] transition-transform"
            >
              Start 7-Day Free Trial
            </Button>
            <Button
              variant="outline"
              size="lg"
              onClick={() => setShowDownloadModal(true)}
              leftIcon={<Monitor className="h-5 w-5 text-amber-500" />}
              className={`w-full sm:w-auto font-bold text-base px-6 ${isLight ? 'bg-white border-slate-300 text-slate-900 hover:bg-slate-100' : 'bg-slate-900 border-slate-800 hover:bg-slate-800 text-white'}`}
            >
              Download Desktop App (.exe)
            </Button>
          </div>
        </div>

        {/* Feature Grid / Capabilities Uses Panel */}
        <div className="space-y-6">
          <div className="text-center">
            <h2 className={`text-xs font-bold uppercase tracking-widest ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Core Capabilities & Uses</h2>
            <p className={`text-xl font-black mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>Engineered For High-Volume Supermarkets</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* 1. Fast POS */}
            <div className={`p-6 rounded-3xl border hover:border-amber-500/50 transition-all duration-300 space-y-4 ${isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900/80 border-slate-800 shadow-xl'}`}>
              <div className="h-12 w-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500">
                <ShoppingCart className="h-6 w-6" />
              </div>
              <h3 className={`text-lg font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Lightning Cashier POS</h3>
              <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                Rapid barcode scanning, instant keyboard shortcuts, multi-cart holding bills, and split tenders (Cash, Card, Digital Wallet).
              </p>
              <div className={`pt-2 border-t text-xs text-amber-600 dark:text-amber-400 font-mono flex items-center gap-1.5 ${isLight ? 'border-slate-100' : 'border-slate-800/80'}`}>
                <Zap className="h-3.5 w-3.5" />
                <span>Zero Latency Processing</span>
              </div>
            </div>

            {/* 2. Inventory & Stock Movements */}
            <div className={`p-6 rounded-3xl border hover:border-cyan-500/50 transition-all duration-300 space-y-4 ${isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900/80 border-slate-800 shadow-xl'}`}>
              <div className="h-12 w-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-600 dark:text-cyan-400">
                <Boxes className="h-6 w-6" />
              </div>
              <h3 className={`text-lg font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Traceable Inventory Ledger</h3>
              <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                Double-entry stock movements, supplier purchase orders, low stock warnings, batch lot tracking, and automated stock adjustments.
              </p>
              <div className={`pt-2 border-t text-xs text-cyan-600 dark:text-cyan-400 font-mono flex items-center gap-1.5 ${isLight ? 'border-slate-100' : 'border-slate-800/80'}`}>
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Zero Untraceable Losses</span>
              </div>
            </div>

            {/* 3. Financial Intelligence */}
            <div className={`p-6 rounded-3xl border hover:border-emerald-500/50 transition-all duration-300 space-y-4 ${isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900/80 border-slate-800 shadow-xl'}`}>
              <div className="h-12 w-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <BarChart3 className="h-6 w-6" />
              </div>
              <h3 className={`text-lg font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Financial & Tax Reports</h3>
              <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                Profit margin calculations, customer credit (udhar) ledgers, supplier settlements, and exportable CSV/PDF Z-Reports.
              </p>
              <div className={`pt-2 border-t text-xs text-emerald-600 dark:text-emerald-400 font-mono flex items-center gap-1.5 ${isLight ? 'border-slate-100' : 'border-slate-800/80'}`}>
                <Database className="h-3.5 w-3.5" />
                <span>Integer Minor Money Safety</span>
              </div>
            </div>
          </div>
        </div>

        {/* Plans & Packages Section */}
        <section id="packages-section" className="space-y-8 scroll-mt-24">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <span className="text-xs font-bold uppercase tracking-widest text-amber-600 dark:text-amber-400">
              Transparent Pricing &amp; Counter Quotas
            </span>
            <h2 className={`text-2xl sm:text-3xl font-black ${isLight ? 'text-slate-900' : 'text-white'}`}>
              MartPOS Plans &amp; Packages
            </h2>
            <p className={`text-xs sm:text-sm ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
              Choose the exact counter capacity your retail store needs. Every package shows your active vs. allowed counters in real time.
            </p>
            <div className={`inline-flex items-center p-1 rounded-xl border ${isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'}`}>
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold transition ${
                  billingCycle === 'monthly'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : isLight
                      ? 'text-slate-600 hover:text-slate-900'
                      : 'text-slate-400 hover:text-white'
                }`}
              >
                Monthly Billing
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('yearly')}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold transition ${
                  billingCycle === 'yearly'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : isLight
                      ? 'text-slate-600 hover:text-slate-900'
                      : 'text-slate-400 hover:text-white'
                }`}
              >
                Yearly (Save up to 2 Months)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {MARTPOS_PACKAGES.map((pkg) => {
              const price = billingCycle === 'monthly' ? pkg.monthlyPkr : pkg.yearlyPkr;
              return (
                <div
                  key={pkg.id}
                  className={`p-6 rounded-3xl border flex flex-col justify-between space-y-5 transition-all ${
                    pkg.highlighted
                      ? isLight
                        ? 'bg-white border-amber-400 ring-2 ring-amber-400/30 shadow-lg'
                        : 'bg-slate-900 border-amber-500 ring-2 ring-amber-500/20 shadow-xl'
                      : isLight
                        ? 'bg-white border-slate-200 shadow-sm hover:border-amber-300'
                        : 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className={`text-lg font-black ${isLight ? 'text-slate-900' : 'text-white'}`}>{pkg.name}</h3>
                      {pkg.badge && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                          {pkg.badge}
                        </span>
                      )}
                    </div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                      <Monitor className="h-3.5 w-3.5" />
                      <span>{pkg.counters}</span>
                    </div>
                    <div className="pt-1">
                      <span className={`text-3xl font-black ${isLight ? 'text-slate-900' : 'text-white'}`}>
                        Rs. {price.toLocaleString()}
                      </span>
                      <span className={`text-xs font-medium ml-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        {price === 0 ? '/ 7 days' : billingCycle === 'monthly' ? '/ month' : '/ year'}
                      </span>
                    </div>
                    <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                      {pkg.description}
                    </p>
                    <ul className="space-y-2 pt-2">
                      {pkg.features.map((feat) => (
                        <li key={feat} className={`flex items-start gap-2 text-xs ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Button
                    variant={pkg.highlighted ? 'primary' : 'outline'}
                    size="sm"
                    onClick={onProceedToLogin}
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                    className={
                      pkg.highlighted
                        ? 'w-full bg-gradient-to-r from-amber-400 to-amber-600 text-slate-950 font-bold border-0'
                        : `w-full font-bold ${isLight ? 'border-slate-300 text-slate-800 hover:bg-slate-100' : 'border-slate-700 text-white hover:bg-slate-800'}`
                    }
                  >
                    {pkg.monthlyPkr === 0 ? 'Start Free Trial' : `Select ${pkg.name}`}
                  </Button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Desktop vs Web Dual Ecosystem */}
        <div className={`p-8 rounded-3xl border space-y-6 ${isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-gradient-to-r from-slate-900 via-slate-900/90 to-amber-950/30 border-slate-800'}`}>
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 font-mono">
                Flexible Deployment
              </span>
              <h3 className={`text-2xl font-black mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>Available on Both Desktop & Cloud Web</h3>
              <p className={`text-xs mt-1 max-w-xl ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                Use the high-speed Native Desktop App on checkout counters with direct printer integration, or manage your mart remotely from anywhere via the Web Portal.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowDownloadModal(true)}
                leftIcon={<Monitor className="h-4 w-4 text-amber-500" />}
                className={isLight ? 'bg-white border-slate-300 text-slate-900 hover:bg-slate-100' : 'bg-slate-950 border-slate-700 text-white'}
              >
                Get Desktop App
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={onProceedToLogin}
                rightIcon={<ArrowRight className="h-4 w-4" />}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold border-0"
              >
                Sign In to Web
              </Button>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className={`border-t py-8 px-6 text-center text-xs relative z-10 flex flex-col items-center gap-2 ${isLight ? 'border-slate-200 bg-white' : 'border-slate-800/80'}`}>
        <p className={`font-semibold tracking-wide ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
          Powered by <span className="text-amber-600 dark:text-amber-400">Zenthropic Technologies</span> · Hyderabad, Sindh, Pakistan
        </p>
        <p className="text-slate-500">
          © 2026 Zenthropic Technologies (Pvt) Ltd. All Rights Reserved. MartPOS Enterprise.
        </p>
      </footer>

      {/* Download Modal */}
      <DownloadDesktopModal
        isOpen={showDownloadModal}
        onClose={() => setShowDownloadModal(false)}
        appName="MartPOS Enterprise Desktop"
        version="v0.1.0"
      />

      {/* Floating MartPOS AI Assistant */}
      {isAiOpen ? (
        <div
          className={`fixed bottom-5 right-5 z-50 w-[390px] sm:w-[460px] max-w-[calc(100vw-2rem)] rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${
            isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-slate-900 border-slate-700 text-slate-100'
          }`}
          style={{ height: '560px', maxHeight: 'calc(100vh - 2.5rem)' }}
        >
          <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950">
            <div className="flex items-center gap-2">
              <Bot className="h-5 w-5" />
              <div>
                <p className="text-sm font-black leading-tight">MartPOS AI Copilot</p>
                <p className="text-[11px] font-semibold opacity-85">Packages, 6 Zenthropic Products, Security &amp; POS Guide</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsAiOpen(false)}
              className="p-1 rounded-lg hover:bg-black/10 transition"
              aria-label="Close AI Assistant"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 text-xs">
            {aiMessages.map((m, idx) => (
              <div key={idx} className={`flex ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 whitespace-pre-line leading-relaxed ${
                    m.sender === 'user'
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : isLight
                        ? 'bg-slate-100 text-slate-800'
                        : 'bg-slate-800 text-slate-200'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
          </div>

          <div className={`px-3 py-2 border-t flex flex-wrap gap-1.5 ${isLight ? 'border-slate-100 bg-slate-50' : 'border-slate-800 bg-slate-950/60'}`}>
            {[
              'Compare packages & prices',
              '3 counters plan?',
              'Offline vs Web?',
              'All 6 Zenthropic products',
              'Security & IGRC features',
            ].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => handleAiSend(chip)}
                className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border transition ${
                  isLight
                    ? 'bg-white border-slate-200 text-slate-700 hover:border-amber-400'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-amber-500'
                }`}
              >
                {chip}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAiSend();
            }}
            className={`p-2.5 border-t flex items-center gap-2 ${isLight ? 'border-slate-200 bg-white' : 'border-slate-800 bg-slate-900'}`}
          >
            <input
              type="text"
              value={aiInput}
              onChange={(e) => setAiInput(e.target.value)}
              placeholder="Ask about plans, counters, pricing..."
              className={`flex-1 text-xs px-3 py-2 rounded-xl border outline-none ${
                isLight
                  ? 'bg-slate-50 border-slate-200 text-slate-900 focus:border-amber-500'
                  : 'bg-slate-950 border-slate-700 text-white focus:border-amber-500'
              }`}
            />
            <button
              type="submit"
              className="p-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold transition"
              aria-label="Send message"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setIsAiOpen(true)}
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-full bg-gradient-to-r from-amber-400 to-amber-600 text-slate-950 font-black text-xs shadow-xl shadow-amber-500/30 hover:scale-105 transition-transform"
        >
          <MessageSquare className="h-4 w-4" />
          <span>Ask MartPOS AI</span>
        </button>
      )}
    </div>
  );
}
